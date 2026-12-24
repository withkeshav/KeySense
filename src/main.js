(function () {
      initUiBasics();

      /* ── ENTROPY CANARY ──────────────────────────────────────────────
       * Checked once, before anything on the page trusts crypto.getRandomValues
       * for key material. See secure-random.js for what this catches and why. */
      (function checkEntropyCanary() {
        var result = secureRandomCanaryCheck();
        if (result.ok) return;
        var box = document.getElementById("entropyCanaryWarning");
        if (!box) return;
        box.textContent = "";
        var title = document.createElement("p");
        title.style.fontWeight = "700";
        title.textContent = "This browser's random number source failed a basic sanity check.";
        box.appendChild(title);
        var detail = document.createElement("p");
        detail.style.marginTop = "6px";
        detail.textContent = result.reason + " Random generation is blocked. Do not trust any seed on this device " +
          "until this is resolved: try a different, up to date browser, and check for any browser " +
          "extension that could be intercepting crypto.getRandomValues.";
        box.appendChild(detail);
        box.style.display = "block";
      })();

      /* ── SEED BAR SYNC ────────────────────────────────────────────────
       * The seed bar is a sticky, read-only display of the current mnemonic.
       * It stays visible on scroll and tab change so the seed is always in view.
       * Hide masks the phrase, Clear empties it. Both buttons only make sense
       * when a seed is actually present, so they track the same state. */
      var seedBarValue = document.getElementById("seedBarValue");
      var seedBarToggle = document.getElementById("seedBarToggle");
      var seedBarClear = document.getElementById("seedBarClear");
      function syncSeedBar() {
        var mn = document.getElementById("mnemonic");
        var v = (mn && mn.value.trim()) || "";
        if (seedBarValue) {
          if (v) {
            seedBarValue.textContent = v;
            seedBarValue.classList.remove("seed-bar-empty");
          } else {
            seedBarValue.textContent = "No practice seed yet - click Generate on Seed to address";
            seedBarValue.classList.add("seed-bar-empty");
            seedBarValue.classList.remove("seed-bar-masked");
          }
        }
        if (seedBarToggle) {
          seedBarToggle.disabled = !v;
          seedBarToggle.textContent = (seedBarValue && seedBarValue.classList.contains("seed-bar-masked")) ? "Show" : "Hide";
        }
        if (seedBarClear) seedBarClear.disabled = !v;
      }
      var mnInput = document.getElementById("mnemonic");
      if (mnInput) {
        mnInput.addEventListener("input", syncSeedBar);
        mnInput.addEventListener("change", syncSeedBar);
      }
      syncSeedBar();

      /* Always set the mnemonic through this, never by assigning .value.
       *
       * The listeners above only fire for typing and paste, not for
       * programmatic assignment, so every code path that set .value directly
       * left the sticky seed bar stale. The worst case was a failed entropy
       * generation: the results area cleared to em dashes while the bar kept
       * showing the previous seed, which is the one thing on screen a user is
       * most likely to copy. */
      /* renderLearnLiveValues is defined inside the DOMContentLoaded closure
       * further down (it needs langSelect and other elements scoped there),
       * so setMnemonic - defined out here - cannot call it by name; that is
       * a different, inner function scope, not merely "not yet defined".
       * typeof on an out-of-scope identifier returns "undefined" rather than
       * throwing, which is why a naive typeof-guard here would silently do
       * nothing. This hook variable is assigned once the real function
       * exists, and by the time any user interaction can call setMnemonic,
       * DOMContentLoaded has always already fired. */
      var learnLiveRenderHook = null;

      function setMnemonic(value) {
        var el = document.getElementById("mnemonic");
        if (!el) return;
        el.value = value;
        syncSeedBar();
        clearDerivationContext();
        /* Programmatic .value assignment fires neither "input" nor "change",
         * so the Learn tab's live-value listeners (attached to those events)
         * never see it. */
        if (typeof learnLiveRenderHook === "function") learnLiveRenderHook();
      }

      async function renderQr(hostEl, text) {
        if (!hostEl || !text) return;
        hostEl.innerHTML = "";
        if (typeof QRCode === "undefined" || !QRCode.toCanvas) return;
        try {
          var canvas = document.createElement("canvas");
          await new Promise(function (resolve, reject) {
            QRCode.toCanvas(canvas, text, { width: 120, margin: 1, color: { dark: "#000000", light: "#ffffff" } }, function (err) {
              if (err) reject(err);
              else resolve();
            });
          });
          hostEl.appendChild(canvas);
        } catch (e) {
          hostEl.textContent = "";
        }
      }

      function featureErrorText(feature, err, opts) {
        opts = opts || {};
        var raw = err && err.message ? err.message : String(err || "Something went wrong.");
        var isSlipPathError = /invalid derivation path/i.test(raw);
        var kind = opts.userInput || isSlipPathError ? "Input error" : "Unexpected error";
        var msg = raw;
        if (isSlipPathError) {
          msg = "SLIP-0010 (Ed25519/Solana) requires all path segments to be hardened. Use Expert mode with Solana output override for auto-hardening, or ensure all segments end with ' in the custom path.";
        }
        return feature + " - " + kind + ": " + msg;
      }

      function showFeatureError(el, feature, err, opts) {
        if (!el) return;
        el.textContent = featureErrorText(feature, err, opts);
        el.style.display = "block";
      }

      function clearFeatureError(el) {
        if (!el) return;
        el.style.display = "none";
        el.textContent = "";
      }

      window.addEventListener("DOMContentLoaded", function () {
        var mnemonicInput = document.getElementById("mnemonic");
        var purposeInput = document.getElementById("purpose");
        var coinTypeInput = document.getElementById("coinType");
        var accountInput = document.getElementById("account");
        var changeInput = document.getElementById("change");
        var indexInput = document.getElementById("index");
        var deriveBtn = document.getElementById("derive");
        var addrSpan = document.getElementById("address");
        var pkSpan = document.getElementById("privateKey");
        var pathSpan = document.getElementById("fullPath");
        var errorDiv = document.getElementById("error");
        var successDiv = document.getElementById("success");
        var loadingDiv = document.getElementById("loading");
        var addressLabel = document.getElementById("addressLabel");
        var pkLabel = document.getElementById("privateKeyLabel");
        var wifBlock = document.getElementById("wifBlock");
        var wifOut = document.getElementById("wifOut");
        var tronEvmRow = document.getElementById("tronEvmRow");
        var tronEvmAddr = document.getElementById("tronEvmAddr");
        var pubKeyCompressed = document.getElementById("pubKeyCompressed");
        var pubKeyUncompressedWrap = document.getElementById("pubKeyUncompressedWrap");
        var pubKeyUncompressed = document.getElementById("pubKeyUncompressed");
        var solanaExtraWrap = document.getElementById("solanaExtraWrap");
        var solanaSecret64 = document.getElementById("solanaSecret64");
        var solanaSecretBase58 = document.getElementById("solanaSecretBase58");
        var solanaKeyHint = document.getElementById("solanaKeyHint");
        var presetPreviewValue = document.getElementById("presetPreviewValue");
        var evmNetworkEl = document.getElementById("evmNetwork");
        var pubKeyLabel = document.getElementById("pubKeyLabel");
        var defaultAddressLabel = addressLabel ? addressLabel.textContent : "Address";
        var defaultPkLabel = pkLabel ? pkLabel.textContent : "Private key";
        var defaultPubKeyLabel = pubKeyLabel ? pubKeyLabel.textContent : "Public key";
        var copyAddressBtn = document.getElementById("copyAddressBtn");
        var printWalletBtn = document.getElementById("printWalletBtn");
        var hasFreshResult = false;
        var deriveGeneration = 0;
        var qrHost = document.getElementById("qrHost");
        var incrementIndex = document.getElementById("incrementIndex");
        var incrementAccount = document.getElementById("incrementAccount");
        var learnGeneration = 0;
        var learnRefreshTimer = null;
        var learnUiInitialized = false;
        var learnDirty = true;

        function selectedMnemonicLang() {
          var ls = document.getElementById("mnemonicLang");
          return ls ? ls.value : "en";
        }

        function applyMnemonicLanguageInfo(info, rerenderLearn) {
          if (!info) return;
          var ls = document.getElementById("mnemonicLang");
          if (ls && ls.value !== info.lang) {
            ls.value = info.lang;
            if (rerenderLearn) {
              if (learnUiInitialized) renderWordlistExplorer();
              markLearnDirty(180);
            }
          }
        }

        function detectMnemonicLanguageInfo(mnemonic, rerenderLearn) {
          var raw = mnemonic == null ? "" : String(mnemonic).trim();
          if (!raw) return null;
          var info = findValidMnemonicWordlist(raw, selectedMnemonicLang());
          if (!info) info = findMatchingWordlistForWords(raw, selectedMnemonicLang());
          applyMnemonicLanguageInfo(info, rerenderLearn);
          return info;
        }

        var presets = {
          eth: { purpose: 44, coinType: 60, account: 0, change: 0, index: 0 },
          "btc-native": { purpose: 84, coinType: 0, account: 0, change: 0, index: 0 },
          "btc-legacy": { purpose: 44, coinType: 0, account: 0, change: 0, index: 0 },
          "btc-segwit": { purpose: 49, coinType: 0, account: 0, change: 0, index: 0 },
          "btc-taproot": { purpose: 86, coinType: 0, account: 0, change: 0, index: 0 },
          solana: { purpose: 44, coinType: 501, account: 0, change: 0, index: 0 },
          ltc: { purpose: 44, coinType: 2, account: 0, change: 0, index: 0 },
          doge: { purpose: 44, coinType: 3, account: 0, change: 0, index: 0 },
          tron: { purpose: 44, coinType: 195, account: 0, change: 0, index: 0 },
          polygon: { purpose: 44, coinType: 60, account: 0, change: 0, index: 0 },
          bsc: { purpose: 44, coinType: 60, account: 0, change: 0, index: 0 },
          avalanche: { purpose: 44, coinType: 60, account: 0, change: 0, index: 0 },
          cosmos: { purpose: 44, coinType: 118, account: 0, change: 0, index: 0 },
          sui: { purpose: 44, coinType: SUI_COIN_TYPE, account: 0, change: 0, index: 0 },
          aptos: { purpose: 44, coinType: APTOS_COIN_TYPE, account: 0, change: 0, index: 0 }
        };

        document.querySelectorAll(".btn-preset").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var presetName = btn.getAttribute("data-preset");
            var preset = presets[presetName];
            if (!preset) return;
            document.querySelectorAll(".btn-preset").forEach(function (b) { b.classList.remove("selected"); });
            btn.classList.add("selected");
            purposeInput.value = preset.purpose;
            coinTypeInput.value = preset.coinType;
            accountInput.value = preset.account;
            changeInput.value = preset.change;
            indexInput.value = preset.index;
            /* If dev mode is on, clear the custom path so the preset path is actually used. */
            var devToggle = document.getElementById("devModeToggle");
            var devCp = document.getElementById("devCustomPath");
            if (devToggle && devToggle.checked && devCp) devCp.value = "";
            updatePathDisplay();
            updateSolanaUiHints();
            deriveKeys();
          });
        });
        if (evmNetworkEl) {
          evmNetworkEl.addEventListener("change", function () {
            var note = document.getElementById("evmNetworkNote");
            var name = evmNetworkEl.options[evmNetworkEl.selectedIndex] ? evmNetworkEl.options[evmNetworkEl.selectedIndex].text : "Ethereum";
            if (note) note.textContent = name + " uses the same EVM address. Gas is paid on " + name + ".";
          });
        }

        function getEffectivePath() {
          var dvt = document.getElementById("devModeToggle");
          var dc = document.getElementById("devCustomPath");
          if (dvt && dvt.checked && dc) {
            var t = dc.value.trim().replace(/\s+/g, "");
            if (t) {
              if (!/^m\//i.test(t)) t = "m/" + t;
              return t;
            }
          }
          return buildPathFromInputs();
        }

        function updatePathDisplay() {
          pathSpan.textContent = getEffectivePath();
        }

        function setResultControlsFresh(fresh) {
          hasFreshResult = !!fresh;
          if (copyAddressBtn) copyAddressBtn.disabled = !hasFreshResult;
          if (printWalletBtn) printWalletBtn.disabled = !hasFreshResult;
        }

        function clearDevBatchResults() {
          var wrap = document.getElementById("devBatchTableWrap");
          var tbody = document.getElementById("devBatchTbody");
          if (wrap) wrap.style.display = "none";
          if (tbody) tbody.textContent = "";
        }

        function clearDevDeriveExtras() {
          var xb = document.getElementById("devXpubBlock");
          var ub = document.getElementById("devUtxoAllBlock");
          if (xb) xb.style.display = "none";
          if (ub) ub.style.display = "none";
          var eo = document.getElementById("devExtKeyOut");
          var uo = document.getElementById("devUtxoAllOut");
          if (eo) eo.innerHTML = "";
          if (uo) uo.innerHTML = "";
          clearDevBatchResults();
        }

        /* Reset every derive result back to its empty state. Callers bump the
         * generation token and clear seed-dependent panels when inputs change. */
        function resetDeriveResults() {
          printableResult = null;
          setResultControlsFresh(false);
          clearPaperWallet();
          clearFeatureError(errorDiv);
          successDiv.style.display = "none";
          successDiv.textContent = "";
          if (addressLabel) addressLabel.textContent = defaultAddressLabel;
          if (pkLabel) pkLabel.textContent = defaultPkLabel;
          if (pubKeyLabel) pubKeyLabel.textContent = defaultPubKeyLabel;
          addrSpan.textContent = "—";
          pkSpan.textContent = "—";
          wifBlock.style.display = "none";
          wifOut.textContent = "—";
          if (tronEvmRow) tronEvmRow.style.display = "none";
          if (tronEvmAddr) tronEvmAddr.textContent = "—";
          if (pubKeyCompressed) pubKeyCompressed.textContent = "—";
          if (pubKeyUncompressedWrap) pubKeyUncompressedWrap.style.display = "none";
          if (pubKeyUncompressed) pubKeyUncompressed.textContent = "—";
          if (solanaExtraWrap) solanaExtraWrap.style.display = "none";
          if (solanaSecret64) solanaSecret64.textContent = "—";
          if (solanaSecretBase58) solanaSecretBase58.textContent = "—";
          if (solanaKeyHint) solanaKeyHint.textContent = "";
          if (presetPreviewValue) presetPreviewValue.textContent = "Pick a chain above to see the address";
          if (qrHost) qrHost.innerHTML = "";
          if (loadingDiv) loadingDiv.style.display = "none";
          clearDevDeriveExtras();
        }

        function invalidateDeriveResults(options) {
          options = options || {};
          deriveGeneration++;
          resetDeriveResults();
          if (options.seedChanged) resetSeedDependentPanels();
        }

        /* Clear also retires every other panel showing data derived from the
         * previous seed: the HD tree (it displays xprvs) and Advanced practice
         * outputs (typo suggestions, word finder, path recovery). Each is
         * restored to its initial hint state rather than just hidden, so a
         * later tab visit cannot mistake stale output for a fresh run. */
        function resetSeedDependentPanels() {
          clearDevDeriveExtras();
          var tc = document.getElementById("treeContainer");
          if (tc) {
            tc.textContent = "";
            var p = document.createElement("p");
            p.className = "hint";
            p.style.textAlign = "center";
            p.style.padding = "24px 0";
            p.style.color = "var(--text-subtle)";
            p.textContent = 'No tree yet. Click "Build tree from current seed" above to start.';
            tc.appendChild(p);
          }
          var ti = document.getElementById("treeInfo");
          if (ti) {
            ti.textContent = "";
            var q = document.createElement("p");
            q.className = "hint";
            q.style.color = "var(--text-subtle)";
            q.textContent = "Click a tree node on the left to see its derived keys, extended key (xprv/xpub) and chain address here.";
            ti.appendChild(q);
          }
          ["typoSuggestOut", "wordFinderOut", "recoveryOut"].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) { el.style.display = "none"; el.textContent = ""; }
          });
        }

        /* One label/value row, built as DOM nodes so the value is always text.
         * Paths come from the free-text custom path field and library error
         * messages quote their offending input, so neither is safe to concatenate
         * into an HTML string. */
        function devOutRow(label, value) {
          var row = document.createElement("div");
          row.className = "dev-out-row";
          var l = document.createElement("span");
          l.textContent = label;
          var v = document.createElement("span");
          v.textContent = value;
          row.appendChild(l);
          row.appendChild(v);
          return row;
        }

        /* Replace an element's contents with a single hint paragraph. Used for
         * messages that quote user input back, such as "Invalid word at position
         * 3: <whatever they typed>". */
        function setHintMessage(el, text, color) {
          if (!el) return;
          el.textContent = "";
          var p = document.createElement("p");
          p.className = "hint";
          if (color) p.style.color = color;
          p.textContent = text;
          el.appendChild(p);
        }

        function fillDevExtendedKeys(hdRoot, path) {
          var block = document.getElementById("devXpubBlock");
          var out = document.getElementById("devExtKeyOut");
          if (!block || !out) return;
          block.style.display = "block";
          out.textContent = "";
          try {
            var branchP = branchPathDropLastTwo(path);
            var branchN = hdRoot.derivePath(branchP);
            var leafN = hdRoot.derivePath(path);
            out.appendChild(devOutRow("Branch path", branchP));
            out.appendChild(devOutRow("Branch XPRV", branchN.extendedKey));
            out.appendChild(devOutRow("Branch XPUB", branchN.neuter().extendedKey));
            out.appendChild(devOutRow("Leaf path", path));
            out.appendChild(devOutRow("Leaf XPRV", leafN.extendedKey));
            out.appendChild(devOutRow("Leaf XPUB", leafN.neuter().extendedKey));
          } catch (err) {
            out.textContent = "";
            var e = document.createElement("span");
            e.style.color = "var(--error)";
            e.textContent = (err && err.message ? err.message : String(err));
            out.appendChild(e);
          }
        }

        function fillDevUtxoAllFormats(secpPrivateKeyHex, devFmt, inferredCoin) {
          var block = document.getElementById("devUtxoAllBlock");
          var out = document.getElementById("devUtxoAllOut");
          if (!block || !out) return;
          var c = devUtxoCoinForAllFormats(devFmt, inferredCoin);
          if (c === null) {
            block.style.display = "none";
            return;
          }
          block.style.display = "block";
          var L = formatUtxoAddressPure(secpPrivateKeyHex, c, 44);
          var W = formatUtxoAddressPure(secpPrivateKeyHex, c, 49);
          var N = formatUtxoAddressPure(secpPrivateKeyHex, c, 84);
          out.textContent = "";
          out.appendChild(devOutRow("Legacy", L.address));
          out.appendChild(devOutRow("P2SH SegWit", W.address));
          out.appendChild(devOutRow("Native SegWit", N.address));
          out.appendChild(devOutRow("WIF", L.wif));
        }

        var printableResult = null;
        function printInputState() {
          return JSON.stringify(['mnemonic', 'bip39Pass', 'purpose', 'coinType', 'account', 'change', 'index', 'devCustomPath', 'devOutputFormat', 'devModeToggle'].map(function (id) {
            var el = document.getElementById(id);
            return el ? (el.type === 'checkbox' ? el.checked : el.value) : '';
          }));
        }

        async function deriveKeys() {
          var deriveToken = ++deriveGeneration;
          resetDeriveResults();
          var printState = printInputState();
          addrSpan.textContent = "Deriving…";
          loadingDiv.style.display = "flex";

          var mnemonic = mnemonicInput.value.trim();
          if (!mnemonic) {
            showFeatureError(errorDiv, "Derive", "Enter a BIP39 seed phrase.", { userInput: true });
            loadingDiv.style.display = "none";
            addrSpan.textContent = "—";
            pkSpan.textContent = "—";
            wifBlock.style.display = "none";
            if (tronEvmRow) tronEvmRow.style.display = "none";
            if (pubKeyCompressed) pubKeyCompressed.textContent = "—";
            if (pubKeyUncompressedWrap) pubKeyUncompressedWrap.style.display = "none";
            if (solanaExtraWrap) solanaExtraWrap.style.display = "none";
            return;
          }

          try {
            var langInfo = detectMnemonicLanguageInfo(mnemonic, false);
            if (!langInfo) {
              showFeatureError(errorDiv, "Derive", "Invalid BIP39 seed phrase (check words, language and checksum).", { userInput: true });
              loadingDiv.style.display = "none";
              addrSpan.textContent = "—";
              pkSpan.textContent = "—";
              wifBlock.style.display = "none";
              if (tronEvmRow) tronEvmRow.style.display = "none";
              if (pubKeyCompressed) pubKeyCompressed.textContent = "—";
              if (pubKeyUncompressedWrap) pubKeyUncompressedWrap.style.display = "none";
              if (solanaExtraWrap) solanaExtraWrap.style.display = "none";
              return;
            }

            updatePathDisplay();
            var path = getEffectivePath();

            var inferred = inferPurposeCoinFromPath(path);
            var purpose  = inferred ? inferred.purpose  : parseInt(purposeInput.value,  10);
            var coinType = inferred ? inferred.coinType : parseInt(coinTypeInput.value, 10);

            var passphraseEl = document.getElementById("bip39Pass");
            var passphrase = passphraseEl ? passphraseEl.value : "";

            var devToggle = document.getElementById("devModeToggle");
            var devFormatEl = document.getElementById("devOutputFormat");
            var devFmt = devToggle && devToggle.checked && devFormatEl ? devFormatEl.value : "auto";

            var context = getDerivationContext(mnemonic, passphrase, langInfo.wordlist);
            var hdNode = context.root;
            var secpPrivateHex = hdNode.derivePath(path).privateKey;

            var result = await applyDevOutputFormat(mnemonic, path, passphrase, secpPrivateHex, purpose, coinType, devFmt, context);
            if (deriveToken !== deriveGeneration || printState !== printInputState()) return;

            var uiCoin = uiCoinTypeFromDevFmt(devFmt, coinType);

            addressLabel.textContent = result.addressLabel;
            if (uiCoin === 501) {
              pkLabel.textContent = "Private key (32-byte Ed25519 seed, hex)";
            } else if (uiCoin === SUI_COIN_TYPE || uiCoin === APTOS_COIN_TYPE) {
              pkLabel.textContent = "Private key (32-byte Ed25519 seed, hex)";
            } else if (uiCoin === 195) {
              pkLabel.textContent = "Private key (secp256k1, hex)";
            } else if (uiCoin === 60) {
              pkLabel.textContent = "Private key (secp256k1, hex)";
            } else if (uiCoin === 0 || uiCoin === 2 || uiCoin === 3) {
              pkLabel.textContent = "Private key (secp256k1, hex)";
            } else if (uiCoin === -1) {
              pkLabel.textContent = "Private key (secp256k1, hex)";
            } else {
              pkLabel.textContent = "Private key";
            }
            addrSpan.textContent = result.address;
            pkSpan.textContent = result.privateHex;
            if (presetPreviewValue) presetPreviewValue.textContent = result.rawOnly ? "Raw key result shown below" : result.address;

            if (result.wif) {
              wifBlock.style.display = "block";
              wifOut.textContent = result.wif;
            } else {
              wifBlock.style.display = "none";
            }

            if (uiCoin === 195 && result.evmStyleAddress && tronEvmRow && tronEvmAddr) {
              tronEvmRow.style.display = "block";
              tronEvmAddr.textContent = result.evmStyleAddress;
            } else if (tronEvmRow) {
              tronEvmRow.style.display = "none";
            }

            if (pubKeyLabel) {
              if (uiCoin === 501 || uiCoin === SUI_COIN_TYPE || uiCoin === APTOS_COIN_TYPE) pubKeyLabel.textContent = "Public key (Ed25519, raw 32-byte hex)";
              else pubKeyLabel.textContent = "Public key (compressed secp256k1, SEC1 hex)";
            }
            if (pubKeyCompressed) pubKeyCompressed.textContent = result.publicKeyHex || "—";
            if (result.publicKeyUncompressedHex && pubKeyUncompressedWrap && pubKeyUncompressed) {
              pubKeyUncompressedWrap.style.display = "block";
              pubKeyUncompressed.textContent = result.publicKeyUncompressedHex;
            } else if (pubKeyUncompressedWrap) {
              pubKeyUncompressedWrap.style.display = "none";
            }

            if ((uiCoin === 501 || uiCoin === SUI_COIN_TYPE || uiCoin === APTOS_COIN_TYPE) && result.solanaSecret64Hex && solanaExtraWrap && solanaSecret64) {
              solanaExtraWrap.style.display = "block";
              solanaSecret64.textContent = result.solanaSecret64Hex;
              if (solanaSecretBase58) {
                try {
                  solanaSecretBase58.textContent = base58Encode(ethers.utils.arrayify(result.solanaSecret64Hex));
                } catch (_) {
                  solanaSecretBase58.textContent = "—";
                }
              }
              if (solanaKeyHint) solanaKeyHint.textContent = result.keyFormatNote || "";
            } else if (solanaExtraWrap) {
              solanaExtraWrap.style.display = "none";
            }

            if (result.rawOnly) {
              if (qrHost) qrHost.innerHTML = "";
            } else {
              await renderQr(qrHost, result.address);
              if (deriveToken !== deriveGeneration || printState !== printInputState()) {
                if (qrHost) qrHost.innerHTML = "";
                return;
              }
            }

            if (devToggle && devToggle.checked) {
               fillDevExtendedKeys(hdNode, path);   // reuse already-computed hdNode - no extra PBKDF2
              fillDevUtxoAllFormats(secpPrivateHex, devFmt, coinType);
            }

            var displayPath = result.resolvedPath || path;
            successDiv.textContent = "Derived path: " + displayPath +
              (result.pathNote ? "  -  " + result.pathNote : "");
            successDiv.style.display = "block";
            if (!result.rawOnly && deriveToken === deriveGeneration && printState === printInputState()) {
              printableResult = { state: printState, data: {
                mnemonic: mnemonic, address: result.address, path: displayPath,
                network: result.addressLabel, privateKey: result.privateHex,
                wif: result.wif || '', pubKey: result.publicKeyHex || '',
                passphraseRequired: passphrase.length > 0
              }};
              setResultControlsFresh(true);
            }
          } catch (e) {
            if (deriveToken !== deriveGeneration) return;
            console.error(e);
            showFeatureError(errorDiv, "Derive", e);
            addrSpan.textContent = "—";
            pkSpan.textContent = "—";
            if (tronEvmRow) tronEvmRow.style.display = "none";
            if (pubKeyCompressed) pubKeyCompressed.textContent = "—";
            if (pubKeyUncompressedWrap) pubKeyUncompressedWrap.style.display = "none";
            if (solanaExtraWrap) solanaExtraWrap.style.display = "none";
            if (qrHost) qrHost.innerHTML = "";
          } finally {
            if (deriveToken === deriveGeneration) loadingDiv.style.display = "none";
          }
        }

        var genBtn = document.getElementById("genMnemonic");
        var wordCountSelect = document.getElementById("mnemonicWordCount");
        var langSelect = document.getElementById("mnemonicLang");
        if (genBtn) genBtn.addEventListener("click", function () {
          clearFeatureError(errorDiv);
          try {
            setMnemonic(randomMnemonic(parseInt(wordCountSelect.value, 10), langSelect.value));
            syncSeedBar();
          } catch (e) {
            showFeatureError(errorDiv, "Generate", e);
          }
        });

        /* Seed bar Hide/Show and Clear. The toggle masks the displayed phrase
         * with a CSS class so it survives re-renders; Clear empties the
         * mnemonic through setMnemonic (which also resyncs the bar) and resets
         * every derived result so no stale key material is left on screen. */
        var seedBarToggleBtn = document.getElementById("seedBarToggle");
        var seedBarClearBtn = document.getElementById("seedBarClear");
        if (seedBarToggleBtn) {
          seedBarToggleBtn.addEventListener("click", function () {
            if (!seedBarValue) return;
            var masked = seedBarValue.classList.toggle("seed-bar-masked");
            seedBarToggleBtn.textContent = masked ? "Show" : "Hide";
          });
        }
        if (seedBarClearBtn) {
          seedBarClearBtn.addEventListener("click", function () {
            setMnemonic("");
            resetDeriveResults();
            resetSeedDependentPanels();
            resetLearnLiveOutputs();
          });
        }

        deriveBtn.addEventListener("click", deriveKeys);

        incrementIndex.addEventListener("click", function () {
          indexInput.value = parseInt(indexInput.value, 10) + 1;
          updatePathDisplay();
          updateSolanaUiHints();
          deriveKeys();
        });

        incrementAccount.addEventListener("click", function () {
          accountInput.value = parseInt(accountInput.value, 10) + 1;
          updatePathDisplay();
          updateSolanaUiHints();
          deriveKeys();
        });

        [purposeInput, coinTypeInput, accountInput, changeInput, indexInput].forEach(function (el) {
          el.addEventListener("input", function () {
            updatePathDisplay();
            updateSolanaUiHints();
            invalidateDeriveResults();
          });
        });

        coinTypeInput.addEventListener("input", updateSolanaUiHints);

        var bip39PassEl = document.getElementById("bip39Pass");
        function syncTypedMnemonicLanguage() {
          if (!mnemonicInput) return;
          var raw = mnemonicInput.value.trim();
          if (!raw) return;
          var wc = raw.split(/\s+/).length;
          if (wc !== 12 && wc !== 15 && wc !== 18 && wc !== 21 && wc !== 24) return;
          detectMnemonicLanguageInfo(raw, true);
        }
        if (mnemonicInput) {
          mnemonicInput.addEventListener("input", syncTypedMnemonicLanguage);
          mnemonicInput.addEventListener("change", syncTypedMnemonicLanguage);
        }
        [mnemonicInput, bip39PassEl].forEach(function (el) {
          if (!el) return;
          el.addEventListener("input", onSeedOrPassphraseChanged);
          el.addEventListener("change", onSeedOrPassphraseChanged);
        });
        [mnemonicInput, purposeInput, coinTypeInput, accountInput, changeInput, indexInput, bip39PassEl].forEach(function (el) {
          if (!el) return;
          el.addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
              e.preventDefault();
              deriveKeys();
            }
          });
        });

        updatePathDisplay();
        updateSolanaUiHints();

        /* ── Developer mode (optional panel; hidden until checkbox) ─────────── */
        (function () {
          var devModeToggle = document.getElementById("devModeToggle");
          var devModePanel = document.getElementById("devModePanel");
          if (devModeToggle && devModePanel) {
            devModeToggle.addEventListener("change", function () {
              var on = devModeToggle.checked;
              devModePanel.classList.toggle("active", on);
              devModePanel.setAttribute("aria-hidden", on ? "false" : "true");
              if (on) {
                var dc = document.getElementById("devCustomPath");
                if (dc && !dc.value.trim()) dc.value = buildPathFromInputs();
                updatePathDisplay();
              }
              invalidateDeriveResults();
            });
          }
          var devCustomPathEl = document.getElementById("devCustomPath");
          if (devCustomPathEl) {
            devCustomPathEl.addEventListener("input", function () {
              if (devModeToggle && devModeToggle.checked) updatePathDisplay();
              invalidateDeriveResults();
            });
          }
          var devOutputFormatEl = document.getElementById("devOutputFormat");
          if (devOutputFormatEl) {
            devOutputFormatEl.addEventListener("change", invalidateDeriveResults);
          }
          var devSyncPathBtn = document.getElementById("devSyncPathBtn");
          if (devSyncPathBtn) {
            devSyncPathBtn.addEventListener("click", function () {
              var dc = document.getElementById("devCustomPath");
              if (dc) dc.value = buildPathFromInputs();
              updatePathDisplay();
              invalidateDeriveResults();
            });
          }
          var devBatchBtn = document.getElementById("devBatchBtn");
          if (devBatchBtn) {
            devBatchBtn.addEventListener("click", async function () {
              var errEl = document.getElementById("error");
              var mnemonic = mnemonicInput.value.trim();
              var batchLangInfo = mnemonic ? detectMnemonicLanguageInfo(mnemonic, false) : null;
              if (!mnemonic || !batchLangInfo) {
                showFeatureError(errEl, "Dev batch", "Enter a valid seed phrase first.", { userInput: true });
                return;
              }
              var from = parseInt(document.getElementById("devBatchFrom").value, 10);
              var to = parseInt(document.getElementById("devBatchTo").value, 10);
              if (isNaN(from) || isNaN(to) || from > to) {
                showFeatureError(errEl, "Dev batch", "Invalid batch range (from <= to).", { userInput: true });
                return;
              }
              if (to - from + 1 > 50) {
                showFeatureError(errEl, "Dev batch", "Max 50 rows per batch (to - from + 1 <= 50).", { userInput: true });
                return;
              }
              var passphraseEl = document.getElementById("bip39Pass");
              var passphrase = passphraseEl ? passphraseEl.value : "";
              var devFormatEl = document.getElementById("devOutputFormat");
              var devFmt = devFormatEl ? devFormatEl.value : "auto";
              var basePath = getEffectivePath();
              var tbody = document.getElementById("devBatchTbody");
              var wrap = document.getElementById("devBatchTableWrap");
              if (!tbody || !wrap) return;
              tbody.innerHTML = "";
              clearFeatureError(errEl);
              try {
                var batchContext = getDerivationContext(mnemonic, passphrase, batchLangInfo.wordlist);
                var hd = batchContext.root;
                for (var bi = from; bi <= to; bi++) {
                  var bp = pathWithLastIndexReplaced(basePath, bi);
                  var inf = inferPurposeCoinFromPath(bp);
                  var purp = inf ? inf.purpose : parseInt(purposeInput.value, 10);
                  var ct = inf ? inf.coinType : parseInt(coinTypeInput.value, 10);
                  var node = hd.derivePath(bp);
                  var pk = node.privateKey;
                  var res = await applyDevOutputFormat(mnemonic, bp, passphrase, pk, purp, ct, devFmt, batchContext);
                  var tr = document.createElement("tr");
                  var addrDisp = res.rawOnly ? "—" : res.address;
                  var displayPath = res.resolvedPath || bp;
                  var cells = [String(bi), displayPath, addrDisp, res.privateHex];
                  for (var ci = 0; ci < cells.length; ci++) {
                    var td = document.createElement("td");
                    td.textContent = cells[ci];
                    tr.appendChild(td);
                  }
                  tbody.appendChild(tr);
                }
                wrap.style.display = "block";
              } catch (be) {
                showFeatureError(errEl, "Dev batch", be);
              }
            });
          }
          var devExtDeriveBtn = document.getElementById("devExtDeriveBtn");
          if (devExtDeriveBtn) {
            devExtDeriveBtn.addEventListener("click", function () {
              var out = document.getElementById("devExtKeyResult");
              var errEl = document.getElementById("error");
              var ext = document.getElementById("devExtKeyInput");
              var cp = document.getElementById("devExtChildPath");
              if (!out || !ext) return;
              var keyStr = ext.value.trim();
              var childPath = cp && cp.value.trim() ? cp.value.trim() : "m/0/0";
              if (!keyStr) {
                out.style.display = "block";
                out.textContent = featureErrorText("Dev extended key", "Paste an xpub or xprv.", { userInput: true });
                return;
              }
              try {
                var root = ethers.utils.HDNode.fromExtendedKey(keyStr);
                var child = deriveFromRelativePath(root, childPath);
                var lines = [];
                lines.push("Resolved child path: " + (childPath.indexOf("m/") === 0 ? childPath : "m/" + childPath.replace(/^m\//i, "")));
                if (child.privateKey) {
                  lines.push("Private key: " + child.privateKey);
                  lines.push("EVM address: " + new ethers.Wallet(child.privateKey).address);
                } else {
                   lines.push("(XPUB only - no private key on this node)");
                  var pub = child.publicKey;
                  if (pub) {
                    try {
                      lines.push("EVM address (from pubkey): " + ethers.utils.computeAddress(pub));
                    } catch (_pe) {
                      lines.push("EVM address (from pubkey): (could not compute)");
                    }
                  }
                }
                lines.push("Node extended key: " + child.extendedKey);
                out.style.display = "block";
                out.textContent = lines.join("\n");
                clearFeatureError(errEl);
              } catch (xe) {
                out.style.display = "block";
                out.textContent = featureErrorText("Dev extended key", xe, { userInput: true });
              }
            });
          }
        })();

        /* ── VANITY MINER ───────────────────────────────────────────────────── */
        var vanityPattern = document.getElementById("vanityPattern");
        var vanityStart  = document.getElementById("vanityStart");
        var vanityStop   = document.getElementById("vanityStop");
        var vanityStats  = document.getElementById("vanityStats");
        var vanityError  = document.getElementById("vanityError");
        var vanityResult = document.getElementById("vanityResult");
        var vanityAddress    = document.getElementById("vanityAddress");
        var vanityPrivateKey = document.getElementById("vanityPrivateKey");
        var vanityPrivateKeyWrap = document.getElementById("vanityPrivateKeyWrap");
        var vanityRevealBtn  = document.getElementById("vanityRevealBtn");
        var lastVanityKey    = "";
        var vanityKeyShown   = false;
        var vanityQrHost     = document.getElementById("vanityQrHost");
        var vanityDiffHint   = document.getElementById("vanityDiffHint");
        var vanityInputLabelEl = document.getElementById("vanityInputLabel");

        function updateVanityHint() {
          var mode = getSelectedVanityMode();
          var raw = vanityPattern ? vanityPattern.value.trim() : "";
          if (vanityInputLabelEl) {
            vanityInputLabelEl.textContent = vanityInputLabel(mode);
          }
          if (vanityDiffHint) {
            var d = vanityDifficulty(raw, mode);
            vanityDiffHint.textContent = d || "";
            vanityDiffHint.style.display = d ? "block" : "none";
          }
        }

        function setVanityControls(r) {
          if (vanityStart) vanityStart.disabled = r;
          if (vanityStop)  vanityStop.disabled  = !r;
        }

        var vanityMiner = createVanityMiner({
          onRunningChange: setVanityControls,
          onProgress: function (txt) {
            vanityStats.textContent = txt;
          },
          onFound: function (result) {
            vanityStats.textContent = "Found in " + result.attempts.toLocaleString() + " attempts (" + result.elapsed + "s)";
            vanityAddress.textContent = result.address;
            lastVanityKey = result.privateKey;
            vanityKeyShown = false;
            if (vanityPrivateKey) vanityPrivateKey.textContent = "—";
            if (vanityPrivateKeyWrap) vanityPrivateKeyWrap.style.display = "none";
            if (vanityRevealBtn) { vanityRevealBtn.textContent = "Reveal private key"; vanityRevealBtn.setAttribute("aria-expanded", "false"); }
            vanityResult.style.display = "block";
            renderQr(vanityQrHost, result.address);
          }
        });

        /* Update hint when mode or pattern changes */
        if (vanityRevealBtn) {
          vanityRevealBtn.addEventListener("click", function () {
            if (!lastVanityKey) return;
            vanityKeyShown = !vanityKeyShown;
            if (vanityPrivateKeyWrap) vanityPrivateKeyWrap.style.display = vanityKeyShown ? "block" : "none";
            if (vanityPrivateKey) vanityPrivateKey.textContent = vanityKeyShown ? lastVanityKey : "—";
            vanityRevealBtn.textContent = vanityKeyShown ? "Hide private key" : "Reveal private key";
            vanityRevealBtn.setAttribute("aria-expanded", String(vanityKeyShown));
          });
        }
        if (vanityStart) {
          vanityStart.addEventListener("click", function () { lastVanityKey = ""; vanityKeyShown = false; });
        }

        document.querySelectorAll("input[name='vanityMode']").forEach(function (r) {
          r.addEventListener("change", updateVanityHint);
        });
        if (vanityPattern) vanityPattern.addEventListener("input", updateVanityHint);
        updateVanityHint();

        if (vanityStart) {
          vanityStart.addEventListener("click", function () {
            clearFeatureError(vanityError);
            try {
              var mode = getSelectedVanityMode();
              var rawInput = vanityPattern ? vanityPattern.value.trim() : "";
              var norm = normalizeVanityPattern(rawInput, mode);
              vanityResult.style.display = "none";
              if (vanityQrHost) vanityQrHost.innerHTML = "";
              vanityMiner.start(norm, mode);
            } catch (ve) {
              showFeatureError(vanityError, "Vanity", ve, { userInput: true });
            }
          });
        }

        if (vanityStop) {
          vanityStop.addEventListener("click", function () {
            vanityMiner.stop();
            vanityStats.textContent = (vanityStats.textContent || "") + " - stopped";
          });
        }

        /* ── BRAIN WALLET ───────────────────────────────────────────────────── */
        var brainPass       = document.getElementById("brainPass");
        var brainBip39Pass  = document.getElementById("brainBip39Pass");
        var brainAccountEl  = document.getElementById("brainAccount");
        var brainAddrIdxEl  = document.getElementById("brainAddrIndex");
        var brainCompute    = document.getElementById("brainCompute");
        var brainError      = document.getElementById("brainError");
        var brainOutput     = document.getElementById("brainOutput");
        var brainMnemonic   = document.getElementById("brainMnemonic");
        var brainAddress    = document.getElementById("brainAddress");
        var brainPrivateKey = document.getElementById("brainPrivateKey");
        var brainQrHost     = document.getElementById("brainQrHost");
        var brainBtcLeg     = document.getElementById("brainBtcLeg");
        var brainBtcSw      = document.getElementById("brainBtcSw");
        var brainBtcWif     = document.getElementById("brainBtcWif");
        var brainTrx        = document.getElementById("brainTrx");
        var brainSol        = document.getElementById("brainSol");
        var brainStrengthWrap = document.getElementById("brainStrengthWrap");
        var brainCompareHost = document.getElementById("brainCompareHost");
        var brainComputeRequestId = 0;

        document.querySelectorAll("[data-brain-sample]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            if (!brainPass) return;
            brainPass.value = btn.getAttribute("data-brain-sample") || "";
            brainPass.dispatchEvent(new Event("input", { bubbles: true }));
            brainPass.focus();
          });
        });

        if (brainPass) {
          brainPass.addEventListener("input", function () {
            var t = brainPass.value;
            if (!t) { if (brainStrengthWrap) brainStrengthWrap.style.display = "none"; return; }
            if (brainStrengthWrap) brainStrengthWrap.style.display = "block";

            /* Two rows only: the baseline, and what you typed. Shown side by
             * side rather than as a score, because a score implies there is a
             * mark to reach and here there is not. */
            var est = estimatePassphraseBits(t);
            renderEntropyComparison(brainCompareHost, [
              { label: "Generate button, 12 words", bits: 128, kind: "baseline" },
              {
                label: est.known ? "Your phrase (a known one)" : "Your phrase, at best",
                bits: est.bits,
                kind: "you"
              }
            ], {
              axisNote: "A full bar is 128 bits, what one click of Generate produces. Search times " +
                "assume 100 trillion guesses a second, which is realistic against the single " +
                "unsalted SHA-256 a brain wallet uses.",
              footnote: est.known
                ? "This exact phrase appears in every password cracking wordlist, so its real " +
                  "strength is zero no matter how long it is. Bitcoin brain wallets built on it " +
                  "were emptied years ago."
                : est.ceiling ? ENTROPY_CEILING_NOTE : null
            });
          });
        }

        if (brainCompute) {
          /* Sync button copies the account and address index into the custom
           * path field as an EVM path. It only fills the input. */
          var brainSyncBtn = document.getElementById("brainSyncPathBtn");
          if (brainSyncBtn) {
            brainSyncBtn.addEventListener("click", function () {
              var cp = document.getElementById("brainCustomPath");
              if (!cp) return;
              var acc = brainAccountEl ? Math.max(0, parseInt(brainAccountEl.value, 10) || 0) : 0;
              var idx = brainAddrIdxEl ? Math.max(0, parseInt(brainAddrIdxEl.value, 10) || 0) : 0;
              cp.value = "m/44'/60'/" + acc + "'/0/" + idx;
            });
          }
          brainCompute.addEventListener("click", async function () {
            brainComputeRequestId += 1;
            var currentRequestId = brainComputeRequestId;
            clearFeatureError(brainError);
            var t = brainPass ? brainPass.value : "";
            if (!t.trim()) {
              showFeatureError(brainError, "Brain Wallet", "Enter a source passphrase.", { userInput: true });
              return;
            }
            try {
              var bip39Extra = brainBip39Pass ? brainBip39Pass.value : "";
              var account    = brainAccountEl  ? Math.max(0, parseInt(brainAccountEl.value,  10) || 0) : 0;
              var addrIdx    = brainAddrIdxEl  ? Math.max(0, parseInt(brainAddrIdxEl.value, 10) || 0) : 0;

              var brain = await deriveBrainWalletData(t, bip39Extra, account, addrIdx);
              brainMnemonic.textContent = brain.phrase;
              var setPathLabel = function(id, p) { var el = document.getElementById(id); if (el) el.textContent = p; };
              setPathLabel("brainEthPath", brain.paths.ethPath);
              setPathLabel("brainBtcLegPath", brain.paths.btcLPath);
              setPathLabel("brainBtcSwPath", brain.paths.btcSPath);
              setPathLabel("brainTrxPath", brain.paths.trxPath);
              setPathLabel("brainSolPath", brain.paths.solPath);

              brainAddress.textContent = brain.ethAddress;
              brainPrivateKey.textContent = brain.ethPrivateKey;
              if (brainBtcLeg) brainBtcLeg.textContent = brain.btcLegacyAddress;
              if (brainBtcSw) brainBtcSw.textContent = brain.btcNativeAddress;
              if (brainBtcWif) brainBtcWif.textContent = brain.btcWif;
              if (brainTrx) brainTrx.textContent = brain.tronAddress;

              if (brainSol) brainSol.textContent = "Deriving…";
              brainOutput.style.display = "block";
              await renderQr(brainQrHost, brain.ethAddress);
              if (currentRequestId !== brainComputeRequestId) return;

              /* Optional custom path override. Fixed outputs above stay for
               * comparison. Empty means no override. */
              var brainCustomInput = document.getElementById("brainCustomPath");
              var brainCustomWrap = document.getElementById("brainCustomWrap");
              var customRaw = brainCustomInput ? brainCustomInput.value.trim().replace(/\s+/g, "") : "";
              if (brainCustomWrap) brainCustomWrap.style.display = "none";
              if (customRaw) {
                try {
                  var customRes = await deriveBrainCustomAddress(brain.phrase, customRaw, bip39Extra);
                  if (currentRequestId !== brainComputeRequestId) return;
                  var customPathEl = document.getElementById("brainCustomPathLabel");
                  var customAddrEl = document.getElementById("brainCustomAddress");
                  var customPkEl = document.getElementById("brainCustomPrivateKey");
                  var customNoteEl = document.getElementById("brainCustomNote");
                  if (customPathEl) customPathEl.textContent = customRes.resolvedPath || customRaw;
                  if (customAddrEl) customAddrEl.textContent = customRes.address;
                  if (customPkEl) customPkEl.textContent = customRes.privateHex || "—";
                  if (customNoteEl) {
                    if (customRes.pathNote) {
                      customNoteEl.textContent = customRes.pathNote;
                      customNoteEl.style.display = "block";
                    } else {
                      customNoteEl.textContent = "";
                      customNoteEl.style.display = "none";
                    }
                  }
                  if (brainCustomWrap) brainCustomWrap.style.display = "block";
                } catch (ce) {
                  if (currentRequestId !== brainComputeRequestId) return;
                  if (brainCustomWrap) brainCustomWrap.style.display = "none";
                  showFeatureError(brainError, "Brain Wallet", ce, { userInput: true });
                }
              }

              (async function () {
                try {
                  var solPromise = deriveBrainSolAddress(brain.phrase, brain.paths.solPath, bip39Extra);
                  var timeoutPromise = new Promise(function (_, reject) {
                    setTimeout(function () { reject(new Error("Solana derivation timed out")); }, 15000);
                  });
                  var solAddr = await Promise.race([solPromise, timeoutPromise]);
                  if (currentRequestId !== brainComputeRequestId) return;
                  if (brainSol) brainSol.textContent = solAddr;
                } catch (se) {
                  if (currentRequestId !== brainComputeRequestId) return;
                  if (brainSol) brainSol.textContent = featureErrorText("Brain Wallet", se);
                }
              })();

            } catch (e) {
              showFeatureError(brainError, "Brain Wallet", e);
            }
          });
        }

        /* ── WALLET PATH COMPARISON ─────────────────────────────────────── */
        var comparePathsBtn = document.getElementById("comparePathsBtn");
        var comparePathsOut = document.getElementById("comparePathsOut");
        if (comparePathsBtn && comparePathsOut) {
          comparePathsBtn.addEventListener("click", async function () {
            comparePathsOut.textContent = "";
            var mn = mnemonicInput.value.trim();
            if (!mn) {
              comparePathsOut.textContent = "Load a public seed phrase in Seed to address first.";
              return;
            }
            var langInfo = detectMnemonicLanguageInfo(mn, false);
            if (!langInfo) {
              comparePathsOut.textContent = "The loaded seed phrase is not valid. Fix it before comparing paths.";
              return;
            }
            var passEl = document.getElementById("bip39Pass");
            var pass = passEl ? passEl.value : "";
            try {
              var ctx = getDerivationContext(mn, pass, langInfo.wordlist);
              var rows = [
                ["cmpAddrMm0", "m/44'/60'/0'/0/0", 44, 60],
                ["cmpAddrMm1", "m/44'/60'/0'/0/1", 44, 60],
                ["cmpAddrLl0", "m/44'/60'/0'/0/0", 44, 60],
                ["cmpAddrLl1", "m/44'/60'/1'/0/0", 44, 60],
                ["cmpAddrSolPhantom", "m/44'/501'/0'/0'", 44, 501],
                ["cmpAddrSolLedger", "m/44'/501'/0'", 44, 501]
              ];
              for (var i = 0; i < rows.length; i++) {
                var row = rows[i];
                var el = document.getElementById(row[0]);
                if (!el) continue;
                var secp = row[3] === 501 ? "" : ctx.root.derivePath(row[1]).privateKey;
                var res = await formatAddress(mn, row[1], row[2], row[3], secp, pass, ctx);
                el.textContent = res.address;
              }
              comparePathsOut.textContent = "Addresses derived locally from the current practice seed. Only public addresses are shown.";
            } catch (err) {
              comparePathsOut.textContent = "Could not compare paths: " + (err && err.message ? err.message : String(err));
            }
          });
        }

        /* ── TOAST + COPY FEEDBACK ───────────────────────────────────────── */
        var toastEl = document.getElementById("toast");
        var toastTimer = null;
        function showToast(msg) {
          if (!toastEl) return;
          toastEl.textContent = msg;
          toastEl.classList.add("show");
          if (toastTimer) clearTimeout(toastTimer);
          toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 2000);
        }
        /* Wrap clipboard writes with toast feedback where copy buttons exist.
         * Kept minimal: any element with data-copy attribute gets a click handler. */
        var COPY_PLACEHOLDERS = ["", "\u2014", "Pick a chain above to see the address", "Deriving\u2026"];
        document.querySelectorAll("[data-copy]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            function copyFailed() {
              showToast("Copy failed - select the value and copy it manually.");
            }
            if (!hasFreshResult) {
              showToast("Derive again before copying.");
              return;
            }
            var target = btn.getAttribute("data-copy");
            var el = document.getElementById(target);
            var text = el && el.textContent ? String(el.textContent).trim() : "";
            if (COPY_PLACEHOLDERS.indexOf(text) !== -1) {
              showToast("Nothing to copy yet - run Derive first.");
              return;
            }
            if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
              copyFailed();
              return;
            }
            try {
              navigator.clipboard.writeText(text).then(function () {
                showToast("\u2713 Copied to clipboard");
              }, copyFailed);
            } catch (_) {
              copyFailed();
            }
          });
        });

        /* ── EXPERT MODE TOGGLE + ENTROPY ACCORDION ──────────────────────── */
        var expertModeToggle = document.getElementById("expertModeToggle");
        var entropyAccord = document.getElementById("entropyAccord");
        var entropyHeader = document.getElementById("entropyHeader");
        var entropyBody = document.getElementById("entropyBody");

        function setAccordion(headerEl, bodyEl, open) {
          if (!headerEl || !bodyEl) return;
          if (open) {
            headerEl.classList.remove("acc-closed");
            headerEl.classList.add("open");
            headerEl.setAttribute("aria-expanded", "true");
            bodyEl.classList.remove("acc-closed");
          } else {
            headerEl.classList.add("acc-closed");
            headerEl.classList.remove("open");
            headerEl.setAttribute("aria-expanded", "false");
            bodyEl.classList.add("acc-closed");
          }
        }
        function toggleAccordion(which) {
          if (which === "entropy") {
            var openEnt = entropyBody.classList.contains("acc-closed");
            setAccordion(entropyHeader, entropyBody, openEnt);
          }
        }
        var ownRandomnessHint = document.getElementById("ownRandomnessHint");
        if (expertModeToggle) {
          expertModeToggle.addEventListener("change", function () {
            if (ownRandomnessHint) ownRandomnessHint.style.display = expertModeToggle.checked ? "block" : "none";
            if (entropyAccord) {
              entropyAccord.style.display = expertModeToggle.checked ? "" : "none";
              if (!expertModeToggle.checked) {
                setAccordion(entropyHeader, entropyBody, false);
              }
            }
          });
        }
        if (entropyHeader) {
          entropyHeader.addEventListener("click", function () { toggleAccordion("entropy"); });
          entropyHeader.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleAccordion("entropy"); }
          });
        }

        /* ── BIP39 TYPO FIXER + 12TH WORD FINDER ─────────────────────────── */
        var typoCheckBtn = document.getElementById("typoCheckBtn");
        var find12thBtn = document.getElementById("find12thBtn");
        var find24thBtn = document.getElementById("find24thBtn");
        var typoSuggestOut = document.getElementById("typoSuggestOut");
        var wordFinderOut = document.getElementById("wordFinderOut");

        function currentLang() {
          return selectedMnemonicLang();
        }

        if (typoCheckBtn) typoCheckBtn.addEventListener("click", function () {
          var mn = mnemonicInput.value.trim();
          if (!mn) { if (typoSuggestOut) { typoSuggestOut.style.display = "block"; typoSuggestOut.innerHTML = '<p class="hint">Enter a seed phrase first.</p>'; } return; }
          detectMnemonicLanguageInfo(mn, true);
          var res = suggestMnemonicFixes(mn, currentLang());
          if (!typoSuggestOut) return;
          typoSuggestOut.style.display = "block";
          if (res.isValid) {
            typoSuggestOut.innerHTML = '<p class="hint" style="color:var(--success);">Seed phrase is valid.</p>';
            return;
          }
          if (res.checksumOnly) {
            typoSuggestOut.innerHTML = '<p class="hint" style="color:var(--error);">All words are valid but the checksum failed. The word order may be wrong, or extra/missing words.</p>';
            return;
          }
          /* Built with DOM nodes rather than an HTML string. s.original is a word
           * the user typed that is NOT in the wordlist, so it is arbitrary text and
           * must never be parsed as markup. This panel is the one place a mnemonic
           * reaches the DOM without passing isValidMnemonic first, because finding
           * typos is the whole point of it. */
          typoSuggestOut.textContent = "";
          var intro = document.createElement("p");
          intro.className = "hint";
          intro.style.marginBottom = "8px";
          intro.textContent = "Found " + res.suggestions.length + " word(s) not in the wordlist:";
          typoSuggestOut.appendChild(intro);

          res.suggestions.forEach(function (s) {
            var box = document.createElement("div");
            box.style.marginBottom = "8px";
            box.style.padding = "8px";
            box.style.border = "1px solid var(--border)";
            box.style.borderRadius = "var(--radius-sm)";

            var label = document.createElement("div");
            label.className = "hint";
            label.appendChild(document.createTextNode("Word #" + (s.index + 1) + ": "));
            var code = document.createElement("code");
            code.style.fontFamily = "var(--mono)";
            code.style.color = "var(--error)";
            code.textContent = s.original;
            label.appendChild(code);
            box.appendChild(label);

            var row = document.createElement("div");
            row.style.marginTop = "4px";
            s.candidates.forEach(function (c) {
              var btn = document.createElement("button");
              btn.type = "button";
              btn.className = "btn-secondary";
              btn.setAttribute("data-fix-index", s.index);
              btn.setAttribute("data-fix-word", c.word);
              btn.style.margin = "2px";
              btn.style.fontSize = "12px";
              btn.textContent = c.word + " (d=" + c.distance + ")";
              row.appendChild(btn);
            });
            box.appendChild(row);
            typoSuggestOut.appendChild(box);
          });

          typoSuggestOut.querySelectorAll("[data-fix-index]").forEach(function (b) {
            b.addEventListener("click", function () {
              var idx = parseInt(b.getAttribute("data-fix-index"), 10);
              var w = b.getAttribute("data-fix-word");
              var words = mnemonicInput.value.trim().split(/\s+/);
              words[idx] = w;
              setMnemonic(words.join(" "));
              showToast("Replaced word " + (idx + 1));
            });
          });
        });

        if (find12thBtn) find12thBtn.addEventListener("click", function () {
          var mn = mnemonicInput.value.trim();
          if (!wordFinderOut) return;
          var words = mn.split(/\s+/);
          if (words.length < 11) {
            wordFinderOut.style.display = "block";
            wordFinderOut.innerHTML = '<p class="hint" style="color:var(--error);">Enter at least 11 words first.</p>';
            return;
          }
          var first11 = words.slice(0, 11).join(" ");
          detectMnemonicLanguageInfo(first11, true);
          wordFinderOut.style.display = "block";
          wordFinderOut.innerHTML = '<p class="hint">Scanning all 2048 candidates...</p>';
          setTimeout(function () {
            var r = findValid12thWords(first11, currentLang());
            if (r.error) { setHintMessage(wordFinderOut, r.error, "var(--error)"); return; }
            /* Built as DOM nodes. The 12th word is wordlist text, not user
             * input, so it cannot carry markup, but keeping this pattern
             * consistent with the typo fixer above means no path in this panel
             * ever concatenates strings into innerHTML. */
            wordFinderOut.textContent = "";
            var intro = document.createElement("p");
            intro.className = "hint";
            intro.style.marginBottom = "8px";
            intro.textContent = "Using the first 11 words, found " + r.validCount + " valid 12th words:";
            wordFinderOut.appendChild(intro);
            var grid = document.createElement("div");
            grid.style.display = "flex";
            grid.style.flexWrap = "wrap";
            grid.style.gap = "6px";
            r.validWords.forEach(function (w) {
              var btn = document.createElement("button");
              btn.type = "button";
              btn.className = "btn-secondary";
              btn.setAttribute("data-append-word", w);
              btn.style.fontSize = "12px";
              btn.textContent = w;
              grid.appendChild(btn);
            });
            wordFinderOut.appendChild(grid);
            wordFinderOut.querySelectorAll("[data-append-word]").forEach(function (b) {
              b.addEventListener("click", function () {
                var w = b.getAttribute("data-append-word");
                var cur = mnemonicInput.value.trim().split(/\s+/);
                cur[11] = w;
                setMnemonic(cur.slice(0, 12).join(" "));
                showToast("12th word set");
              });
            });
          }, 30);
        });

        if (find24thBtn) find24thBtn.addEventListener("click", function () {
          var mn = mnemonicInput.value.trim();
          if (!wordFinderOut) return;
          var words = mn.split(/\s+/);
          if (words.length < 23) {
            wordFinderOut.style.display = "block";
            wordFinderOut.innerHTML = '<p class="hint" style="color:var(--error);">Enter at least 23 words first.</p>';
            return;
          }
          var first23 = words.slice(0, 23).join(" ");
          detectMnemonicLanguageInfo(first23, true);
          wordFinderOut.style.display = "block";
          wordFinderOut.innerHTML = '<p class="hint">Scanning all 2048 candidates (24th word)...</p>';
          setTimeout(function () {
            var r = findValid24thWords(first23, currentLang());
            if (r.error) { setHintMessage(wordFinderOut, r.error, "var(--error)"); return; }
            var show = r.validWords.slice(0, 40);
            wordFinderOut.textContent = "";
            var intro = document.createElement("p");
            intro.className = "hint";
            intro.style.marginBottom = "8px";
            intro.textContent = "Using the first 23 words, found " + r.validCount + " valid 24th words (showing first " + show.length + "):";
            wordFinderOut.appendChild(intro);
            var grid = document.createElement("div");
            grid.style.display = "flex";
            grid.style.flexWrap = "wrap";
            grid.style.gap = "6px";
            grid.style.maxHeight = "160px";
            grid.style.overflowY = "auto";
            show.forEach(function (w) {
              var btn = document.createElement("button");
              btn.type = "button";
              btn.className = "btn-secondary";
              btn.setAttribute("data-append-word24", w);
              btn.style.fontSize = "11px";
              btn.textContent = w;
              grid.appendChild(btn);
            });
            wordFinderOut.appendChild(grid);
            wordFinderOut.querySelectorAll("[data-append-word24]").forEach(function (b) {
              b.addEventListener("click", function () {
                var w = b.getAttribute("data-append-word24");
                var cur = mnemonicInput.value.trim().split(/\s+/);
                cur[23] = w;
                setMnemonic(cur.slice(0, 24).join(" "));
                showToast("24th word set");
              });
            });
          }, 30);
        });

        /* ── PHYSICAL ENTROPY GENERATOR ──────────────────────────────────── */
        var diceInput = document.getElementById("diceInput");
        var coinInput = document.getElementById("coinInput");
        var entropyWordsSel = document.getElementById("entropyWords");
        var entropyGenBtn = document.getElementById("entropyGenBtn");
        var entropyProgress = document.getElementById("entropyProgress");
        var entropyErrorEl = document.getElementById("entropyError");
        var rollDiceBtn = document.getElementById("rollDiceBtn");
        var flipCoinBtn = document.getElementById("flipCoinBtn");
        var rollManyBtn = document.getElementById("rollManyBtn");
        var clearEntropyBtn = document.getElementById("clearEntropyBtn");
        var entropyStage = document.getElementById("entropyStage");
        var diceFaceEl = document.getElementById("diceFace");
        var coinFaceEl = document.getElementById("coinFace");
        var entropyBar = document.getElementById("entropyBar");
        var entropySavedSalt = document.getElementById("entropySavedSalt");
        var entropyMuted = false;

        /* Web Audio sound engine - synthesized, no external files.
         * A single lazy AudioContext created on first user gesture. */
        var audioCtx = null;
        function getAudio() {
          if (audioCtx) return audioCtx;
          try {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (AC) audioCtx = new AC();
          } catch (e) { audioCtx = null; }
          return audioCtx;
        }
        function playTone(freq, dur, type, vol) {
          if (entropyMuted) return;
          var ctx = getAudio();
          if (!ctx) return;
          try {
            if (ctx.state === "suspended") ctx.resume();
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = type || "sine";
            osc.frequency.value = freq;
            gain.gain.value = vol || 0.12;
            gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + dur);
          } catch (e) {}
        }
        function diceClack() {
          playTone(180, 0.08, "square", 0.10);
          setTimeout(function () { playTone(120, 0.06, "square", 0.08); }, 60);
        }
        function coinDing() {
          playTone(880, 0.12, "triangle", 0.14);
          setTimeout(function () { playTone(1320, 0.18, "triangle", 0.10); }, 80);
        }
        function successChime() {
          playTone(523, 0.12, "sine", 0.12);
          setTimeout(function () { playTone(659, 0.12, "sine", 0.12); }, 110);
          setTimeout(function () { playTone(784, 0.22, "sine", 0.12); }, 220);
        }

        /* Render a dice face with the pip grid (3x3). val is 1-6. */
        function renderDiceFace(val) {
          if (!diceFaceEl) return;
          diceFaceEl.hidden = false;
          if (coinFaceEl) coinFaceEl.hidden = true;
          diceFaceEl.setAttribute("data-val", String(val));
          diceFaceEl.innerHTML =
            '<div class="dice-pip pip-tl"></div><div class="dice-pip pip-tr"></div><div class="dice-pip pip-ml"></div>' +
            '<div class="dice-pip pip-c"></div><div class="dice-pip pip-mr"></div>' +
            '<div class="dice-pip pip-bl"></div><div class="dice-pip pip-br"></div>';
          diceFaceEl.classList.remove("rolling");
          void diceFaceEl.offsetWidth;  /* force reflow so animation restarts */
          diceFaceEl.classList.add("rolling");
        }
        function renderCoinFace(val) {
          if (!coinFaceEl) return;
          coinFaceEl.hidden = false;
          if (diceFaceEl) diceFaceEl.hidden = true;
          coinFaceEl.textContent = val;
          coinFaceEl.classList.remove("flipping");
          void coinFaceEl.offsetWidth;
          coinFaceEl.classList.add("flipping");
        }
        function clearStage() {
          if (diceFaceEl) diceFaceEl.hidden = true;
          if (coinFaceEl) coinFaceEl.hidden = true;
        }

        var entropyNeedHint = document.getElementById("entropyNeedHint");
        var entropyReproducible = document.getElementById("entropyReproducible");
        var entropyLowOverride = document.getElementById("entropyLowOverride");
        var entropySaltWrap = document.getElementById("entropySaltWrap");
        var entropyProvenanceHost = document.getElementById("entropyProvenance");

        /* True when the user has asked for a seed built from their rolls alone. */
        function entropyIsReproducible() {
          return !!(entropyReproducible && entropyReproducible.checked);
        }
        function entropyAllowsLow() {
          return !!(entropyLowOverride && entropyLowOverride.checked);
        }

        function updateEntropyProgress() {
          if (!entropyProgress) return;
          var wc = entropyWordsSel ? parseInt(entropyWordsSel.value, 10) : 12;
          var needed = bitsNeededForWords(wc);
          var rolls = diceInput ? diceInput.value.trim() : "";
          var flips = coinInput ? coinInput.value.trim() : "";
          var bits = entropyBitsCollected(rolls, flips);
          entropyProgress.textContent = entropyProgressHtml(bits, needed);
          if (entropyBar) {
            var pct = Math.min(100, Math.round((bits / needed) * 100));
            entropyBar.style.width = pct + "%";
            if (pct >= 100) entropyBar.classList.add("full");
            else entropyBar.classList.remove("full");
          }

          /* Gate both generate buttons until the input carries enough randomness.
           * entropyDeriveBtn is looked up here rather than captured, because it
           * is not assigned until further down the file and this function runs
           * once before that happens. Capturing it would leave the derive button
           * ungated on first paint. */
          var shortfall = (rolls || flips) ? entropyShortfallMessage(rolls, flips, wc) : null;
          var blocked = !!shortfall && !entropyAllowsLow();
          var deriveBtnEl = document.getElementById("entropyDeriveBtn");
          if (entropyGenBtn) entropyGenBtn.disabled = blocked;
          if (deriveBtnEl) deriveBtnEl.disabled = blocked;
          if (entropyNeedHint) {
            entropyNeedHint.textContent = shortfall || "";
            entropyNeedHint.style.display = shortfall ? "block" : "none";
          }
        }
        if (diceInput) diceInput.addEventListener("input", updateEntropyProgress);
        if (coinInput) coinInput.addEventListener("input", updateEntropyProgress);
        if (entropyWordsSel) entropyWordsSel.addEventListener("change", updateEntropyProgress);
        if (entropyLowOverride) entropyLowOverride.addEventListener("change", updateEntropyProgress);
        updateEntropyProgress();

        /* Show exactly which tagged parts (dice / coins / CSPRNG salt) went
         * into this generate, mirroring entropyToMnemonic's own construction
         * via entropyProvenanceParts. Hidden in reproducible mode when there
         * is nothing but the rolls themselves to show. */
        function showEntropySalt(dice, coins, saltHex) {
          if (!entropySaltWrap || !entropyProvenanceHost) return;
          var parts = entropyProvenanceParts(dice, coins, saltHex);
          entropyProvenanceHost.textContent = "";
          if (!parts.length) {
            entropySaltWrap.style.display = "none";
            return;
          }
          parts.forEach(function (p) {
            learnRenderKeyValueRow(entropyProvenanceHost, p.tag + "  " + p.label, p.value, { small: true });
          });
          entropySaltWrap.style.display = "block";
        }

        /* Shared options for both generate buttons, so the two paths cannot drift. */
        function entropyOptions() {
          var deterministic = entropyIsReproducible();
          var savedSalt = entropySavedSalt ? entropySavedSalt.value.trim() : "";
          return {
            deterministic: deterministic,
            allowLowEntropy: entropyAllowsLow(),
            saltHex: deterministic ? null : (savedSalt || null)
          };
        }

        /* Append one char to the active input and trigger the visual+sound. */
        function appendRoll(mode, ch) {
          if (mode === "dice") {
            if (diceInput) {
              diceInput.value += ch;
              diceInput.dispatchEvent(new Event("input"));
            }
            renderDiceFace(parseInt(ch, 10));
            diceClack();
          } else {
            if (coinInput) {
              coinInput.value += ch;
              coinInput.dispatchEvent(new Event("input"));
            }
            renderCoinFace(ch);
            coinDing();
          }
        }

        /* These buttons simulate throws using the browser CSPRNG, the same source
         * Simple mode uses. They are here to show the pipeline working. Randomness
         * that does not depend on this machine has to be typed in by hand. */
        if (!secureRandomAvailable()) {
          if (rollDiceBtn) { rollDiceBtn.disabled = true; rollDiceBtn.title = SECURE_RANDOM_UNAVAILABLE_MSG; }
          if (flipCoinBtn) { flipCoinBtn.disabled = true; flipCoinBtn.title = SECURE_RANDOM_UNAVAILABLE_MSG; }
          if (rollManyBtn) { rollManyBtn.disabled = true; rollManyBtn.title = SECURE_RANDOM_UNAVAILABLE_MSG; }
        }

        if (rollDiceBtn) rollDiceBtn.addEventListener("click", function () {
          try {
            appendRoll("dice", secureDieFace());
          } catch (e) {
            showFeatureError(entropyErrorEl, "Entropy", e);
          }
        });
        if (flipCoinBtn) flipCoinBtn.addEventListener("click", function () {
          try {
            appendRoll("coin", secureCoinFace());
          } catch (e) {
            showFeatureError(entropyErrorEl, "Entropy", e);
          }
        });
        if (rollManyBtn) rollManyBtn.addEventListener("click", function () {
          /* Auto-roll 50 dice so a 12-word phrase reaches its 128-bit gate. */
          var i = 0;
          var total = 50;
          var timer = setInterval(function () {
            if (i >= total) { clearInterval(timer); successChime(); return; }
            try {
              appendRoll("dice", secureDieFace());
            } catch (e) {
              clearInterval(timer);
              showFeatureError(entropyErrorEl, "Entropy", e);
              return;
            }
            i++;
          }, 25);
        });
        if (clearEntropyBtn) clearEntropyBtn.addEventListener("click", function () {
          if (diceInput) diceInput.value = "";
          if (coinInput) coinInput.value = "";
          if (entropySavedSalt) entropySavedSalt.value = "";
          clearStage();
          showEntropySalt(null, null, null);
          updateEntropyProgress();
        });

        if (entropyGenBtn) entropyGenBtn.addEventListener("click", async function () {
          clearFeatureError(entropyErrorEl);
          var rolls = diceInput ? diceInput.value.trim() : "";
          var flips = coinInput ? coinInput.value.trim() : "";
          var wc = entropyWordsSel ? parseInt(entropyWordsSel.value, 10) : 12;
          if (!rolls && !flips) {
            showFeatureError(entropyErrorEl, "Entropy", "Roll dice or flip coins first.", { userInput: true });
            return;
          }
          try {
            /* Both sources feed one entropy pool, plus the browser CSPRNG unless
             * reproducible mode is ticked. Changing any of them changes the seed. */
            var r = entropyToMnemonic(rolls, flips, wc, currentLang(), entropyOptions());
            setMnemonic(r.phrase);
            showEntropySalt(rolls, flips, r.saltHex);
            showToast(r.lowEntropy
              ? "Demo phrase generated. Not enough randomness for real use."
              : "Generated " + r.wordCount + "-word seed phrase from your rolls");
            successChime();
            updateEntropyProgress();
            deriveKeys();
            toggleAccordion("entropy");
          } catch (e) {
            /* On validation error, wipe stale results so the screen does not
             * show an old address that no longer matches the current input. */
            setMnemonic("");
            addrSpan.textContent = "\u2014";
            pkSpan.textContent = "\u2014";
            showFeatureError(entropyErrorEl, "Entropy", e, { userInput: true });
          }
        });

        /* ── LITE DERIVE FROM ROLLS (full pipeline in the entropy panel) ── */
        var entropyChainSelect = document.getElementById("entropyChainSelect");
        var entropyDeriveBtn = document.getElementById("entropyDeriveBtn");
        if (entropyDeriveBtn) entropyDeriveBtn.addEventListener("click", async function () {
          clearFeatureError(entropyErrorEl);
          var rolls = diceInput ? diceInput.value.trim() : "";
          var flips = coinInput ? coinInput.value.trim() : "";
          var wc = entropyWordsSel ? parseInt(entropyWordsSel.value, 10) : 12;
          if (!rolls && !flips) {
            showFeatureError(entropyErrorEl, "Entropy", "Roll dice or flip coins first.", { userInput: true });
            return;
          }
          try {
            var r = entropyToMnemonic(rolls, flips, wc, currentLang(), entropyOptions());
            setMnemonic(r.phrase);
            showEntropySalt(rolls, flips, r.saltHex);
            /* Apply the selected chain preset (reuses the existing presets map). */
            var presetName = entropyChainSelect ? entropyChainSelect.value : "eth";
            var preset = presets[presetName];
            if (preset) {
              purposeInput.value = preset.purpose;
              coinTypeInput.value = preset.coinType;
              accountInput.value = preset.account;
              changeInput.value = preset.change;
              indexInput.value = preset.index;
              var devToggle = document.getElementById("devModeToggle");
              var devCp = document.getElementById("devCustomPath");
              if (devToggle && devToggle.checked && devCp) devCp.value = "";
              updatePathDisplay();
              updateSolanaUiHints();
            }
            showToast("Derived " + (presetName) + " address from your rolls");
            successChime();
            updateEntropyProgress();
            deriveKeys();
            toggleAccordion("entropy");
            /* Scroll the results into view so the user sees the address. */
            var resultsCard = document.querySelector('[data-content="derive"] .card:nth-of-type(4)');
            if (resultsCard) resultsCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
          } catch (e) {
            setMnemonic("");
            addrSpan.textContent = "\u2014";
            pkSpan.textContent = "\u2014";
            showFeatureError(entropyErrorEl, "Entropy", e, { userInput: true });
          }
        });

        /* ── PATH RECOVERY ASSISTANT ────────────────────────────────────── */
        var recoveryTarget = document.getElementById("recoveryTarget");
        var recoveryScanBtn = document.getElementById("recoveryScanBtn");
        var recoveryOut = document.getElementById("recoveryOut");
        var recoveryErrorEl = document.getElementById("recoveryError");

        if (recoveryScanBtn) recoveryScanBtn.addEventListener("click", async function () {
          clearFeatureError(recoveryErrorEl);
          var mn = mnemonicInput.value.trim();
          var target = recoveryTarget ? recoveryTarget.value.trim() : "";
          if (!mn) { showFeatureError(recoveryErrorEl, "Recovery", "Enter a seed phrase in Step 1 first.", { userInput: true }); return; }
          if (!target) { showFeatureError(recoveryErrorEl, "Recovery", "Enter the target address to match.", { userInput: true }); return; }
          var recoveryLangInfo = detectMnemonicLanguageInfo(mn, false);
          if (!recoveryLangInfo) { showFeatureError(recoveryErrorEl, "Recovery", "Seed phrase is invalid.", { userInput: true }); return; }
          if (recoveryOut) { recoveryOut.style.display = "block"; recoveryOut.innerHTML = '<p class="hint">Scanning ' + WALLET_PATHS.length + ' paths...</p>'; }
          var passEl = document.getElementById("bip39Pass");
          var pass = passEl ? passEl.value : "";
          try {
            var recoveryContext = getDerivationContext(mn, pass, recoveryLangInfo.wordlist);
            var res = await scanPathsForAddress(mn, pass, target, recoveryContext, recoveryLangInfo.wordlist);
            if (recoveryOut) recoveryOut.innerHTML = matchesToHtml(res);
          } catch (e) {
            showFeatureError(recoveryErrorEl, "Recovery", e);
          }
        });

        /* ── PAPER WALLET PRINT ─────────────────────────────────────────── */
        if (printWalletBtn) printWalletBtn.addEventListener("click", async function () {
          if (!printableResult || printableResult.state !== printInputState()) {
            showToast("Derive again with the current settings before printing.");
            return;
          }
          printWalletBtn.disabled = true;
          try { await printPaperWallet(printableResult.data); }
          catch (e) { showToast("Printing stopped: " + e.message); }
          finally { printWalletBtn.disabled = !hasFreshResult; }
        });

        /* ── HD TREE INSPECTOR ──────────────────────────────────────────── */
        var treeBuildBtn = document.getElementById("treeBuildBtn");
        var treeContainer = document.getElementById("treeContainer");
        var treeInfo = document.getElementById("treeInfo");
        var treeErrorEl = document.getElementById("treeError");

        if (treeInfo) {
          treeInfo.addEventListener("click", function (e) {
            var btn = e.target && e.target.closest ? e.target.closest("[data-tree-copy]") : null;
            if (!btn) return;
            var target = document.getElementById(btn.getAttribute("data-tree-copy"));
            var text = target && target.textContent ? String(target.textContent).trim() : "";
            if (!text) { showToast("Nothing to copy yet."); return; }
            if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
              showToast("Copy failed - select the value and copy it manually.");
              return;
            }
            try {
              navigator.clipboard.writeText(text).then(function () {
                showToast("✓ Copied to clipboard");
              }, function () {
                showToast("Copy failed - select the value and copy it manually.");
              });
            } catch (_) {
              showToast("Copy failed - select the value and copy it manually.");
            }
          });
        }

        if (treeBuildBtn) treeBuildBtn.addEventListener("click", function () {
          clearFeatureError(treeErrorEl);
          var mn = mnemonicInput.value.trim();
          var treeLangInfo = mn ? detectMnemonicLanguageInfo(mn, false) : null;
          if (!mn || !treeLangInfo) {
            showFeatureError(treeErrorEl, "Tree", "Enter a valid seed phrase in Step 1 first.", { userInput: true });
            return;
          }
          var passEl = document.getElementById("bip39Pass");
          var pass = passEl ? passEl.value : "";
          var treeContext = null;
          try { treeContext = getDerivationContext(mn, pass, treeLangInfo.wordlist); } catch (_) {}
          var model = buildTreeModel(mn, pass);
          renderTree(model, treeContainer, async function (path, node) {
            if (!treeInfo) return;
            treeInfo.innerHTML = '<p class="hint">Deriving ' + path + '...</p>';
            try {
              var info = await deriveNodeInfo(mn, path, pass, treeContext, node, treeLangInfo.wordlist);
              treeInfo.innerHTML = nodeInfoToHtml(info);
            } catch (e) {
              setHintMessage(treeInfo, String(e.message || e), "var(--error)");
            }
          });
          if (treeInfo) treeInfo.innerHTML = '<p class="hint" style="color:var(--text-subtle);">Tree built. Click any node on the left to derive its keys and chain address. Click a branch node again to expand or collapse its children.</p>';
        });

        /* ── TRUST, ADDRESS DECODER AND RESTORE PRACTICE ─────────────────── */
        function openTabAndScroll(tabName, targetId) {
          var tab = document.querySelector('.tab[data-tab="' + tabName + '"]');
          if (tab) tab.click();
          var target = targetId ? document.getElementById(targetId) : null;
          if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        var offlineBadgeLink = document.getElementById("offlineBadgeLink");
        if (offlineBadgeLink) offlineBadgeLink.addEventListener("click", function (e) {
          e.preventDefault();
          openTabAndScroll("about", "trustOffline");
        });
        var homeTrustLink = document.getElementById("homeTrustLink");
        if (homeTrustLink) homeTrustLink.addEventListener("click", function (e) {
          e.preventDefault();
          openTabAndScroll("about", "trustOffline");
        });
        function openVerifyChecks(e) {
          if (e) e.preventDefault();
          var checksTab = document.querySelector('.learn-tab[data-learn-section="checks"]');
          if (checksTab) checksTab.click();
          openTabAndScroll("learn", "verifyCard");
        }
        var openVerifyFromTrust = document.getElementById("openVerifyFromTrust");
        if (openVerifyFromTrust) openVerifyFromTrust.addEventListener("click", openVerifyChecks);
        var startVerifyLink = document.getElementById("startVerifyLink");
        if (startVerifyLink) startVerifyLink.addEventListener("click", openVerifyChecks);

        var addressDecoderInput = document.getElementById("addressDecoderInput");
        var addressDecoderBtn = document.getElementById("addressDecoderBtn");
        var addressDecoderOut = document.getElementById("addressDecoderOut");
        function renderAddressDecoderResult() {
          if (!addressDecoderOut) return;
          var result = inspectAddress(addressDecoderInput ? addressDecoderInput.value : "");
          addressDecoderOut.textContent = "";
          addressDecoderOut.style.display = "block";
          var heading = document.createElement("p");
          heading.className = "hint";
          heading.style.marginBottom = "4px";
          heading.style.color = result.ok ? "var(--success)" : "var(--error)";
          heading.style.fontWeight = "600";
          heading.textContent = result.title || "Address check";
          addressDecoderOut.appendChild(heading);
          if (result.summary) {
            var summary = document.createElement("p");
            summary.className = "hint";
            summary.style.marginTop = "0";
            summary.textContent = result.summary;
            addressDecoderOut.appendChild(summary);
          }
          (result.rows || []).forEach(function (row) {
            learnRenderKeyValueRow(addressDecoderOut, row.label, row.value, { small: true });
          });
          (result.notes || []).forEach(function (note) {
            var p = document.createElement("p");
            p.className = "hint";
            p.style.marginTop = "6px";
            p.style.marginBottom = "0";
            p.textContent = note;
            addressDecoderOut.appendChild(p);
          });
        }
        if (addressDecoderBtn) addressDecoderBtn.addEventListener("click", renderAddressDecoderResult);
        if (addressDecoderInput) addressDecoderInput.addEventListener("keydown", function (e) {
          if (e.key === "Enter") { e.preventDefault(); renderAddressDecoderResult(); }
        });

        var restoreGuideChange = document.getElementById("restoreGuideChange");
        var restoreGuideRun = document.getElementById("restoreGuideRun");
        var restoreGuideOut = document.getElementById("restoreGuideOut");
        var restoreGuideToken = 0;
        var restoreGuideStarted = false;
        async function runRestoreGuide() {
          if (!restoreGuideOut) return;
          var token = ++restoreGuideToken;
          var change = restoreGuideChange ? restoreGuideChange.value : "passphrase";
          restoreGuideOut.textContent = "";
          var busy = document.createElement("p");
          busy.className = "hint";
          busy.textContent = "Deriving the public example...";
          restoreGuideOut.appendChild(busy);
          var baseline = await deriveRestoreScenario("none");
          var changed = await deriveRestoreScenario(change);
          if (token !== restoreGuideToken) return;
          restoreGuideOut.textContent = "";
          if (baseline.ok) {
            learnRenderKeyValueRow(restoreGuideOut, "Original public address (" + baseline.path + ")", baseline.address, { small: true });
          }
          if (!changed.ok) {
            var fail = document.createElement("p");
            fail.className = "hint";
            fail.style.marginTop = "8px";
            fail.style.color = "var(--error)";
            fail.textContent = changed.explain || changed.error || "No address can be derived.";
            restoreGuideOut.appendChild(fail);
          } else {
            learnRenderKeyValueRow(restoreGuideOut, "After this change (" + changed.path + ")", changed.address, { small: true, color: changed.address === (baseline && baseline.address) ? "var(--success)" : "var(--accent)" });
            var explanation = document.createElement("p");
            explanation.className = "hint";
            explanation.style.marginTop = "8px";
            explanation.textContent = changed.explain;
            restoreGuideOut.appendChild(explanation);
          }
          var note = document.createElement("p");
          note.className = "hint";
          note.style.marginBottom = "0";
          note.textContent = "An address match does not prove funds or ownership. This page checks no balance and uses only the public test phrase.";
          restoreGuideOut.appendChild(note);
        }
        function ensureRestoreGuideShown() {
          if (restoreGuideStarted) return;
          restoreGuideStarted = true;
          runRestoreGuide();
        }
        if (restoreGuideRun) restoreGuideRun.addEventListener("click", runRestoreGuide);
        if (restoreGuideChange) restoreGuideChange.addEventListener("change", runRestoreGuide);

        var testRestoreChange = document.getElementById("testRestoreChange");
        var testRestoreRun = document.getElementById("testRestoreRun");
        var testRestoreOut = document.getElementById("testRestoreOut");
        var testRestoreToken = 0;
        async function runTestRestore() {
          if (!testRestoreOut) return;
          var token = ++testRestoreToken;
          var change = testRestoreChange ? testRestoreChange.value : "none";
          testRestoreOut.textContent = "";
          var busy = document.createElement("p");
          busy.className = "hint";
          busy.textContent = "Rebuilding the public example...";
          testRestoreOut.appendChild(busy);
          var recorded = await deriveRestoreScenario("none");
          var restored = await deriveRestoreScenario(change);
          if (token !== testRestoreToken) return;
          testRestoreOut.textContent = "";
          if (!restored.ok) {
            var fail = document.createElement("p");
            fail.className = "hint";
            fail.style.color = "var(--error)";
            fail.textContent = restored.explain || restored.error || "No address can be derived.";
            testRestoreOut.appendChild(fail);
            return;
          }
          var fingerprintMatch = restored.fingerprint === recorded.fingerprint;
          var addressMatch = restored.address === recorded.address;
          learnRenderKeyValueRow(testRestoreOut, "Recorded master fingerprint", recorded.fingerprint, { small: true });
          learnRenderKeyValueRow(testRestoreOut, "Restored master fingerprint", restored.fingerprint + " (" + (fingerprintMatch ? "match" : "different") + ")", { small: true, color: fingerprintMatch ? "var(--success)" : "var(--error)" });
          learnRenderKeyValueRow(testRestoreOut, "Recorded first address", recorded.address, { small: true });
          learnRenderKeyValueRow(testRestoreOut, "Restored first address", restored.address, { small: true, color: addressMatch ? "var(--success)" : "var(--error)" });
          learnRenderKeyValueRow(testRestoreOut, "Restored path", restored.path, { small: true });
          var verdict = document.createElement("p");
          verdict.className = "hint";
          verdict.style.marginTop = "8px";
          verdict.style.fontWeight = "600";
          if (fingerprintMatch && addressMatch) {
            verdict.textContent = "Restore matches. The same words, passphrase and path rebuilt the same public keys.";
          } else if (!fingerprintMatch) {
            verdict.textContent = "Fingerprint and address both differ. A different passphrase changes the seed, so the whole wallet changes.";
          } else {
            verdict.textContent = "The fingerprint matches but the address differs. The seed is the same; the wallet is on a different path or address index.";
          }
          testRestoreOut.appendChild(verdict);
          var explanation = document.createElement("p");
          explanation.className = "hint";
          explanation.style.marginBottom = "0";
          explanation.textContent = restored.explain;
          testRestoreOut.appendChild(explanation);
        }
        if (testRestoreRun) testRestoreRun.addEventListener("click", runTestRestore);
        if (testRestoreChange) testRestoreChange.addEventListener("change", runTestRestore);

        /* ── LEARN -> ENTROPY CROSS-LINK ─────────────────────────────────── */
        /* ── BLOCKCHAIN GUIDE: rows load their preset ───────────────────────
         * Turns the reference table from something you read into something you
         * can run, using the same presets map the buttons on Home
         * already use. */
        function applyGuidePreset(presetName) {
          var preset = presets[presetName];
          if (!preset) return;
          purposeInput.value = preset.purpose;
          coinTypeInput.value = preset.coinType;
          accountInput.value = preset.account;
          changeInput.value = preset.change;
          indexInput.value = preset.index;
          var devToggle = document.getElementById("devModeToggle");
          var devCp = document.getElementById("devCustomPath");
          if (devToggle && devToggle.checked && devCp) devCp.value = "";
          var deriveTab = document.querySelector('.tab[data-tab="derive"]');
          if (deriveTab) deriveTab.click();
          updatePathDisplay();
          updateSolanaUiHints();
          deriveKeys();
          showToast("Loaded the " + presetName + " preset");
          if (pathSpan) pathSpan.scrollIntoView({ behavior: "smooth", block: "center" });
        }

        document.querySelectorAll("tr.guide-row").forEach(function (row) {
          var presetName = row.getAttribute("data-preset");
          row.addEventListener("click", function () { applyGuidePreset(presetName); });
          /* role="button" without keyboard support is a trap for anyone not
           * using a mouse, so wire Enter and Space the way a button behaves. */
          row.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
              e.preventDefault();
              applyGuidePreset(presetName);
            }
          });
        });

        /* ── LEARN STEP 3: read only path builder preview ─────────────────
         * Two sliders shape a fixed Bitcoin path (purpose 44, coin 0). Labels
         * come from the existing learnPathSegments; nothing here writes to
         * the Home inputs. */
        var learnPathAccount = document.getElementById("learnPathAccount");
        var learnPathIndex = document.getElementById("learnPathIndex");
        var learnPathAccountLabel = document.getElementById("learnPathAccountLabel");
        var learnPathIndexLabel = document.getElementById("learnPathIndexLabel");
        var learnPathBuilderHost = document.getElementById("learnPathBuilderPreview");
        function renderLearnPathBuilder() {
          if (!learnPathAccount || !learnPathIndex || !learnPathBuilderHost) return;
          var acc = Math.max(0, parseInt(learnPathAccount.value, 10) || 0);
          var idx = Math.max(0, parseInt(learnPathIndex.value, 10) || 0);
          if (learnPathAccountLabel) learnPathAccountLabel.textContent = String(acc);
          if (learnPathIndexLabel) learnPathIndexLabel.textContent = String(idx);
          var previewPath = "m/44'/0'/" + acc + "'/0/" + idx;
          learnRenderStep3(learnPathBuilderHost, learnPathSegments(previewPath), previewPath);
          var note = document.createElement("p");
          note.className = "hint";
          note.style.marginTop = "8px";
          note.style.marginBottom = "0";
          note.textContent = "Read only. Seed to address is untouched.";
          learnPathBuilderHost.appendChild(note);
        }
        if (learnPathAccount) {
          learnPathAccount.addEventListener("input", renderLearnPathBuilder);
          learnPathAccount.addEventListener("change", renderLearnPathBuilder);
        }
        if (learnPathIndex) {
          learnPathIndex.addEventListener("input", renderLearnPathBuilder);
          learnPathIndex.addEventListener("change", renderLearnPathBuilder);
        }

        /* ── LEARN STEP 3: empty wallet guided task ───────────────────────
         * One click per path. Reuses the same preset logic as the guide rows
         * above, so behaviour matches Step 2 of the Home exactly. */
        var learnTryLegacyBtn = document.getElementById("learnTryLegacyBtn");
        if (learnTryLegacyBtn) learnTryLegacyBtn.addEventListener("click", function () {
          applyGuidePreset("btc-legacy");
        });
        var learnTryNativeBtn = document.getElementById("learnTryNativeBtn");
        if (learnTryNativeBtn) learnTryNativeBtn.addEventListener("click", function () {
          applyGuidePreset("btc-native");
        });

        /* ── ENTROPY COMPARISON (Learn step 1) ──────────────────────────── */
        var learnCompareHost = document.getElementById("learnCompareHost");
        var compareInput = document.getElementById("compareInput");
        var compareRateSlider = document.getElementById("compareRateSlider");
        var compareRateLabel = document.getElementById("compareRateLabel");

        function currentGuessRate() {
          var exp = compareRateSlider ? parseInt(compareRateSlider.value, 10) : 14;
          return Math.pow(10, isNaN(exp) ? 14 : exp);
        }

        function renderLearnCompare() {
          if (!learnCompareHost) return;
          var rate = currentGuessRate();
          if (compareRateLabel) compareRateLabel.textContent = entropyGuessRateLabel(rate);
          var rows = entropyReferenceRows();
          var typed = compareInput ? compareInput.value : "";
          if (typed) {
            var est = estimatePassphraseBits(typed);
            rows.push({
              label: est.known ? "Your phrase (a known one)" : "Your phrase, at best",
              bits: est.bits,
              kind: "you"
            });
            /* Keep the list ordered strongest first so the reader's own entry
             * lands visually where it belongs rather than always at the bottom. */
            rows.sort(function (a, b) { return b.bits - a.bits; });
          }
          var typedEst = typed ? estimatePassphraseBits(typed) : null;
          renderEntropyComparison(learnCompareHost, rows, {
            guessRate: rate,
            footnote: !typedEst ? null
              : typedEst.known
                ? "That exact phrase is in every cracking wordlist, so its real strength is zero " +
                  "regardless of length."
                : typedEst.ceiling ? ENTROPY_CEILING_NOTE : null
          });
        }
        if (compareInput) compareInput.addEventListener("input", renderLearnCompare);
        if (compareRateSlider) compareRateSlider.addEventListener("input", renderLearnCompare);

        /* ── L1/L2: LIVE VALUES + CHECKSUM DEMO IN THE 5-STEP WALKTHROUGH ── */
        var checksumLastWordInput = document.getElementById("checksumLastWord");
        var checksumResultHost = document.getElementById("checksumResultHost");
        var checksumDemoBaseKey = null;

        function renderChecksumDemo(breakdown) {
          if (!checksumResultHost || !breakdown.valid) return;
          var firstWords = breakdown.words.slice(0, -1).map(function (w) { return w.word; }).join(" ");
          /* Only overwrite the input's own value when the underlying seed
           * actually changed, never on every re-render, or a path-field
           * change elsewhere on the page would erase what the user is
           * mid-typing here. */
          if (checksumLastWordInput && checksumDemoBaseKey !== breakdown.entropyHex) {
            checksumDemoBaseKey = breakdown.entropyHex;
            checksumLastWordInput.value = breakdown.words[breakdown.words.length - 1].word;
          }
          learnRenderChecksumDemo(checksumResultHost, firstWords,
            checksumLastWordInput ? checksumLastWordInput.value : "", breakdown.lang || selectedMnemonicLang());
        }
        if (checksumLastWordInput) {
          checksumLastWordInput.addEventListener("input", function () {
            var mn = document.getElementById("mnemonic");
            var bd = learnEntropyBreakdown(mn ? mn.value : "", selectedMnemonicLang());
            if (!bd.valid) return;
            var firstWords = bd.words.slice(0, -1).map(function (w) { return w.word; }).join(" ");
            learnRenderChecksumDemo(checksumResultHost, firstWords, checksumLastWordInput.value,
              bd.lang || selectedMnemonicLang());
          });
        }

        var passphraseBranchInput = document.getElementById("passphraseBranchInput");
        var passphraseBranchHost = document.getElementById("passphraseBranchHost");
        var lastMnemonicForDerive = LEARN_FALLBACK_MNEMONIC;
        if (passphraseBranchInput) {
          passphraseBranchInput.addEventListener("input", function () {
            markLearnDirty(180);
          });
        }

        /* W2: access-scope exercise. accessScopeCtx is rebuilt each render and
         * reused across whichever of the 4 panels is currently selected. */
        var accessScopeCurrent = "words";
        var accessScopeCtx = {};
        var accessScopeHost = document.getElementById("accessScopeHost");
        document.querySelectorAll(".access-scope-btn").forEach(function (btn) {
          btn.addEventListener("click", function () {
            document.querySelectorAll(".access-scope-btn").forEach(function (b) {
              b.classList.toggle("active", b === btn);
              b.style.background = b === btn ? "var(--accent-soft)" : "";
              b.style.borderColor = b === btn ? "var(--accent)" : "";
            });
            accessScopeCurrent = btn.getAttribute("data-scope");
            if (!accessScopeCtx || !accessScopeCtx.masterKeyBreakdown) {
              if (accessScopeHost) accessScopeHost.textContent = "";
              return;
            }
            learnRenderAccessScope(accessScopeHost, accessScopeCurrent, accessScopeCtx);
          });
        });

        function learnIsVisible() {
          return document.body.dataset.view === "learn";
        }

        function cancelLearnRefresh() {
          if (learnRefreshTimer) {
            clearTimeout(learnRefreshTimer);
            learnRefreshTimer = null;
          }
        }

        function scheduleLearnRefresh(delay) {
          cancelLearnRefresh();
          learnRefreshTimer = setTimeout(function () {
            learnRefreshTimer = null;
            if (!learnIsVisible()) return;
            renderLearnLiveValues();
          }, delay);
        }

        function clearLearnLiveDom() {
          LEARN_LIVE_HOST_IDS.forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.textContent = "";
          });
          accessScopeCtx = {};
          learnDiagramSignature = null;
        }

        function onSeedGenerated() {
          clearDerivationContext();
          invalidateDeriveResults({ seedChanged: true });
          learnGeneration++;
          learnDirty = true;
          cancelLearnRefresh();
          if (learnUiInitialized && !learnIsVisible()) clearLearnLiveDom();
          if (learnUiInitialized && learnIsVisible()) scheduleLearnRefresh(0);
        }

        function onSeedOrPassphraseChanged() {
          clearDerivationContext();
          invalidateDeriveResults({ seedChanged: true });
          learnGeneration++;
          learnDirty = true;
          cancelLearnRefresh();
          if (learnUiInitialized && !learnIsVisible()) clearLearnLiveDom();
          if (learnUiInitialized && learnIsVisible()) scheduleLearnRefresh(180);
        }

        function markLearnDirty(delay) {
          learnGeneration++;
          learnDirty = true;
          cancelLearnRefresh();
          if (learnUiInitialized && learnIsVisible()) scheduleLearnRefresh(delay || 0);
        }

        var LEARN_LIVE_HOST_IDS = [
          "learnStep1Live", "learnStep2Live", "learnStep3Live", "learnStep4Live", "learnStep5Live",
          "learnChainGrid", "checksumResultHost", "passphraseBranchHost", "accessScopeHost",
          "walletMismatchHost", "learnBitExplorer",
          "vizStep1", "vizStep1Chart", "vizStep2", "vizStep3", "vizStep4", "vizStep5", "vizStep6"
        ];
        var LEARN_DERIVED_HOST_IDS = [
          "learnStep2Live", "learnStep3Live", "learnStep4Live", "learnStep5Live",
          "learnChainGrid", "passphraseBranchHost", "accessScopeHost", "walletMismatchHost",
          "vizStep2", "vizStep3", "vizStep4", "vizStep5", "vizStep6"
        ];

        function resetLearnLiveOutputs() {
          learnGeneration++;
          learnDirty = true;
          cancelLearnRefresh();
          clearLearnLiveDom();
          lastMnemonicForDerive = LEARN_FALLBACK_MNEMONIC;
          var panel = document.querySelector('.tab-content[data-content="learn"]');
          if (panel) panel.removeAttribute("aria-busy");
          if (learnUiInitialized && learnIsVisible()) scheduleLearnRefresh(0);
        }

        var learnVerifyStarted = false;
        function renderLearnVerifyWhenVisible() {
          if (learnVerifyStarted) return;
          var host = document.getElementById("learnVerifyHost");
          if (!host) return;
          function run() {
            if (learnVerifyStarted) return;
            learnVerifyStarted = true;
            learnRenderVerifyBadges(host, learnVerifyVectors());
          }
          if (typeof IntersectionObserver === "function") {
            var observer = new IntersectionObserver(function (entries) {
              for (var i = 0; i < entries.length; i++) {
                if (entries[i].isIntersecting) {
                  observer.disconnect();
                  run();
                  return;
                }
              }
            }, { rootMargin: "200px" });
            observer.observe(host);
          } else {
            setTimeout(run, 0);
          }
        }

        function ensureLearnUi() {
          if (learnUiInitialized) return;
          learnUiInitialized = true;
          renderLearnPathBuilder();
          renderLearnCompare();
          renderWordlistExplorer();
          renderLearnVerifyWhenVisible();
        }

        function openLearnTab() {
          if (!learnUiInitialized) ensureLearnUi();
          if (learnDirty || !document.getElementById("learnStep1Live").textContent) {
            renderLearnLiveValues();
          }
        }

        function renderLearnLiveValues() {
          var generation = ++learnGeneration;
          learnDirty = false;
          cancelLearnRefresh();
          var panel = document.querySelector('.tab-content[data-content="learn"]');
          if (panel) panel.setAttribute("aria-busy", "true");
          try {
            var mnEl = document.getElementById("mnemonic");
            var passphrase = document.getElementById("bip39Pass");
            passphrase = passphrase ? passphrase.value : "";
            var rawMnemonic = mnEl ? mnEl.value.trim() : "";
            if (rawMnemonic) {
              var beforeLang = selectedMnemonicLang();
              detectMnemonicLanguageInfo(rawMnemonic, false);
              if (learnUiInitialized && selectedMnemonicLang() !== beforeLang) renderWordlistExplorer();
            }
            var lang = selectedMnemonicLang();
            var breakdown = learnEntropyBreakdown(rawMnemonic, lang);
            var effectiveLang = breakdown.lang || lang;
            learnRenderStep1(document.getElementById("learnStep1Live"), breakdown);
            renderChecksumDemo(breakdown);
            /* 3b: bit-flip explorer keeps its own scratch state and re-seeds only
             * when the entropy changes, so passing the live breakdown on every
             * render is safe - unrelated input changes do not reset the user's
             * flips. No-op when invalid (state cleared inside). */
            learnRenderBitExplorer(document.getElementById("learnBitExplorer"), breakdown, effectiveLang);
            if (!breakdown.valid) {
              LEARN_DERIVED_HOST_IDS.forEach(function (id) {
                var el = document.getElementById(id);
                if (el) el.textContent = "";
              });
              accessScopeCtx = {};
              learnDiagramSignature = null;
              return;
            }
            var mnemonicForDerive = breakdown.usedFallback ? LEARN_FALLBACK_MNEMONIC : mnEl.value.trim();
            lastMnemonicForDerive = mnemonicForDerive;
            var learnWordlist = getWordlist(effectiveLang);
            var context = getDerivationContext(mnemonicForDerive, passphrase, learnWordlist);
            var wordsOnlyContext = passphrase ? getDerivationContext(mnemonicForDerive, "", learnWordlist) : context;
            learnRenderPassphraseBranch(passphraseBranchHost, mnemonicForDerive,
              passphraseBranchInput ? passphraseBranchInput.value : "", wordsOnlyContext, learnWordlist);

            var masterKeyBreakdown = learnMasterKeyBreakdown(mnemonicForDerive, passphrase, context);
            var wordsOnlyBreakdown = passphrase
              ? learnMasterKeyBreakdown(mnemonicForDerive, "", wordsOnlyContext)
              : masterKeyBreakdown;
            learnRenderStep2(document.getElementById("learnStep2Live"), masterKeyBreakdown);

            accessScopeCtx = {
              masterKeyBreakdown: masterKeyBreakdown,
              wordsOnlyBreakdown: wordsOnlyBreakdown,
              wordCount: breakdown.wordCount,
              xpubOnly: learnXpubOnlyDemo(mnemonicForDerive, passphrase, "m/44'/60'/0'", context),
              parentRecovery: learnParentKeyRecovery(mnemonicForDerive, passphrase, "m/44'/60'/0'", 0, context)
            };
            learnRenderAccessScope(accessScopeHost, accessScopeCurrent, accessScopeCtx);

            var path = buildPathFromInputs();
            var segments = learnPathSegments(path);
            learnRenderStep3(document.getElementById("learnStep3Live"), segments, path);
            learnRenderWalletMismatch(document.getElementById("walletMismatchHost"),
              learnWalletMismatchDemo(mnemonicForDerive, passphrase, context));

            /* The hardened vs normal comparison only exists on secp256k1.
             * Always use a Bitcoin path here, even when the main page is set
             * to a Solana, Sui or Aptos path. */
            learnRenderStep4(document.getElementById("learnStep4Live"),
              learnHardenedComparison(mnemonicForDerive, passphrase, "m/84'/0'/0'/0", 0, context));

            learnRenderStep5(document.getElementById("learnStep5Live"),
              learnAddressPipeline(mnemonicForDerive, passphrase, context));

            /* 3i: the drawings, built from the same live values the panels above
             * show. One call, and it is a no-op when the primitives are missing,
             * so the Learn tab still works if src/learn-visuals.js fails to
             * load. */
            learnRenderDiagrams({
              mnemonic: mnemonicForDerive,
              passphrase: passphrase,
              path: path,
              lang: effectiveLang,
              context: context
            });

            /* Address derivation is async (Ed25519 chains, QR-free here), so
             * this runs after the synchronous steps above rather than blocking
             * them; the grid fills in a beat later on a slow device. */
            renderChainGrid(mnemonicForDerive, passphrase, context, generation);
          } finally {
            if (panel && generation === learnGeneration) panel.removeAttribute("aria-busy");
          }
        }

        /* W1: the same account-0/index-0 address on every chain this tool
         * supports, reusing the exact preset map and formatAddress call the
         * main Derive flow uses - no new derivation logic, just the same
         * pipeline run nine times instead of once. */
        var CHAIN_GRID_CHAINS = [
          { key: "eth", label: "Ethereum" },
          { key: "btc-native", label: "Bitcoin" },
          { key: "solana", label: "Solana" },
          { key: "tron", label: "Tron" },
          { key: "ltc", label: "Litecoin" },
          { key: "doge", label: "Dogecoin" },
          { key: "cosmos", label: "Cosmos" },
          { key: "sui", label: "Sui" },
          { key: "aptos", label: "Aptos" }
        ];

        async function renderChainGrid(mnemonicForDerive, passphrase, context, generation) {
          var host = document.getElementById("learnChainGrid");
          if (!host) return;
          var root = context.root;
          var results = await Promise.all(CHAIN_GRID_CHAINS.map(async function (c) {
            var preset = presets[c.key];
            if (!preset) return { label: c.label, error: true };
            var path = (preset.coinType === 501 || preset.coinType === SUI_COIN_TYPE || preset.coinType === APTOS_COIN_TYPE)
              ? "m/" + preset.purpose + "'/" + preset.coinType + "'/" + preset.account + "'/" + preset.index + "'"
              : "m/" + preset.purpose + "'/" + preset.coinType + "'/" + preset.account + "'/" + preset.change + "/" + preset.index;
            try {
              var secpPrivateHex = root.derivePath(path).privateKey;
              var res = await formatAddress(mnemonicForDerive, path, preset.purpose, preset.coinType, secpPrivateHex, passphrase || "", context);
              return { label: c.label, address: res.address };
            } catch (e) {
              return { label: c.label, error: true };
            }
          }));
          if (generation !== learnGeneration) return;
          learnRenderChainGrid(host, results);
        }

        ["mnemonic", "bip39Pass", "purpose", "coinType", "account", "change", "index"].forEach(function (id) {
          var el = document.getElementById(id);
          if (!el) return;
          if (id === "mnemonic" || id === "bip39Pass") return;
          el.addEventListener("input", function () { markLearnDirty(180); });
          el.addEventListener("change", function () { markLearnDirty(180); });
        });
        /* Bridges the scope gap for setMnemonic, defined in the outer
         * closure - see the comment on learnLiveRenderHook there. */
        learnLiveRenderHook = onSeedGenerated;

        /* 3h: wordlist explorer. Follows the mnemonic language select, same
         * as the rest of the Learn tab. */
        var wordlistSearchInput = document.getElementById("wordlistSearch");
        var wordlistExplorerHost = document.getElementById("wordlistExplorerHost");
        function renderWordlistExplorer() {
          learnRenderWordlistExplorer(wordlistExplorerHost,
            langSelect ? langSelect.value : "en",
            wordlistSearchInput ? wordlistSearchInput.value : "");
        }
        if (wordlistSearchInput) wordlistSearchInput.addEventListener("input", renderWordlistExplorer);
        if (langSelect) langSelect.addEventListener("change", function () {
          if (learnUiInitialized) renderWordlistExplorer();
          markLearnDirty(180);
        });

        var homeStartCourse = document.getElementById("homeStartCourse");
        if (homeStartCourse) homeStartCourse.addEventListener("click", function (e) {
          e.preventDefault();
          var courseTab = document.querySelector('.tab[data-tab="course"]');
          if (courseTab) courseTab.click();
        });

        document.addEventListener("keysense:tabchange", function (e) {
          var name = e && e.detail ? e.detail.name : "";
          if (name === "learn") openLearnTab();
          else cancelLearnRefresh();
          if (name === "experiments") ensureRestoreGuideShown();
        });
        if (learnIsVisible()) openLearnTab();

        var learnOpenEntropy = document.getElementById("learnOpenEntropy");
        if (learnOpenEntropy) learnOpenEntropy.addEventListener("click", function (e) {
          e.preventDefault();
          var deriveTab = document.querySelector('.tab[data-tab="derive"]');
          if (deriveTab) deriveTab.click();
          if (expertModeToggle && !expertModeToggle.checked) {
            expertModeToggle.checked = true;
            expertModeToggle.dispatchEvent(new Event("change"));
          }
          toggleAccordion("entropy");
          if (entropyHeader) entropyHeader.scrollIntoView({ behavior: "smooth", block: "center" });
        });

        /* Reverse of the link above: from the entropy lab's bit counter across to
         * the comparison that explains what a bit count is worth. */
        var entropyOpenCompare = document.getElementById("entropyOpenCompare");
        if (entropyOpenCompare) entropyOpenCompare.addEventListener("click", function (e) {
          e.preventDefault();
          var learnTab = document.querySelector('.tab[data-tab="learn"]');
          if (learnTab) learnTab.click();
          /* The comparison sits inside walkthrough step 1, so switching tabs is
           * not enough: if the reader left the stepper on another step it would
           * still be hidden. showStep lives in a closure in ui.js with no
           * external handle, but the step dots are clickable, so clicking the
           * first one is the supported way to drive it from out here. */
          var firstStep = document.querySelector('.learn-step[data-step="1"]');
          if (firstStep) firstStep.click();
          var host = document.getElementById("learnCompareHost");
          if (host) host.scrollIntoView({ behavior: "smooth", block: "center" });
        });

        /* ── SEED LEAVING WARNING ─────────────────────────────────────────
         * Only a page that actually holds a practice seed warns. Moving
         * between in-page views keeps the seed, so only document navigation
         * prompts. The seed is never written to storage. */
        document.addEventListener("click", function (event) {
          var anchor = event.target && event.target.closest ? event.target.closest("a[href]") : null;
          if (!anchor) return;
          var href = anchor.getAttribute("href");
          if (!href || href.charAt(0) === "#") return;
          var url;
          try { url = new URL(href, location.href); } catch (_) { return; }
          if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search) return;
          var seedInput = document.getElementById("mnemonic");
          if (!seedInput || !seedInput.value.trim()) return;
          if (!window.confirm("Your practice seed stays on this page and is cleared when you leave. Continue?")) {
            event.preventDefault();
            event.stopPropagation();
          }
        }, true);

        /* ── WALLET LOOKS EMPTY DIAGNOSTIC ──────────────────────────────── */
        (function initEmptyDiagnostic() {
          var btn = document.getElementById("emptyCheckBtn");
          var out = document.getElementById("emptyCheckOut");
          if (!btn || !out) return;
          btn.addEventListener("click", function () {
            var chainEl = document.getElementById("emptyChain");
            var walletEl = document.getElementById("emptyWallet");
            var indexEl = document.getElementById("emptyIndex");
            var chain = chainEl ? chainEl.value : "eth";
            var wallet = walletEl ? walletEl.value : "other";
            var indexVal = indexEl ? parseInt(indexEl.value, 10) : 0;
            if (isNaN(indexVal) || indexVal < 0) indexVal = 0;
            var passEl = document.getElementById("emptyPass");
            var wordEl = document.getElementById("emptyWord");
            var pathEl = document.getElementById("emptyPath");
            var causes = [];
            if (passEl && passEl.checked) causes.push(["Passphrase may differ", "The same seed phrase with a different passphrase opens a different valid wallet. There is no error message. Try the passphrase you recorded, including spaces and capital letters."]);
            if (wordEl && wordEl.checked) causes.push(["Last word or word order", "A changed last word or reordered words can fail the checksum or open a different empty wallet. Compare every word and its order against your backup."]);
            if (pathEl && pathEl.checked) causes.push(["Address type or path may differ", "Check purpose, coin type, account and address index. Compare the path styles above and check your wallet's documentation."]);
            if (indexVal > 0) causes.push(["Address index is above zero", "Some wallets show account 0 index 0 by default. Check the original wallet's address index (" + indexVal + ")."]);
            if (chain === "sol" && (wallet === "metamask" || wallet === "ledger")) causes.push(["Solana path style", "Solana uses Ed25519 keys and fully hardened paths. Phantom-style wallets commonly use m/44'/501'/0'/0'. Check the path your wallet uses."]);
            if (chain === "sol" && wallet === "phantom") causes.push(["Solana account or index", "Confirm you are on the Solana network and check the account and index. Solana paths are fully hardened."]);
            if (chain === "eth" && wallet === "phantom") causes.push(["Wrong network or wallet", "Phantom is mainly a Solana wallet. For an EVM address, check it in an EVM wallet with coin type 60."]);
            if (chain === "btc" && wallet === "metamask") causes.push(["Bitcoin address type", "MetaMask does not manage a native Bitcoin wallet. Use a Bitcoin wallet and check whether it expects purpose 44, 49, 84 or 86."]);
            if (!causes.length) causes.push(["Check the network and seed", "Confirm you selected the right network or coin and entered the right seed phrase. If they match, check the address index and your wallet's documentation."]);
            out.textContent = "";
            var heading = document.createElement("p");
            heading.style.margin = "0";
            heading.style.fontWeight = "700";
            heading.textContent = "Likely causes to check:";
            out.appendChild(heading);
            var list = document.createElement("ul");
            causes.forEach(function (pair) {
              var li = document.createElement("li");
              var strong = document.createElement("strong");
              strong.textContent = pair[0] + ": ";
              li.appendChild(strong);
              li.appendChild(document.createTextNode(pair[1]));
              list.appendChild(li);
            });
            out.appendChild(list);
            var next = document.createElement("p");
            next.className = "hint";
            next.style.margin = "10px 0 0";
            next.appendChild(document.createTextNode("Try the restore cards in "));
            var recoveryLink = document.createElement("a");
            recoveryLink.href = "#advanced-practice";
            recoveryLink.textContent = "Recovery";
            next.appendChild(recoveryLink);
            next.appendChild(document.createTextNode(" with a public test phrase."));
            out.appendChild(next);
          });
        })();

        /* ── ADDRESS POISONING MINI DRILL ───────────────────────────────── */
        (function initPoisonCheck() {
          var btn = document.getElementById("poisonCheckBtn");
          var out = document.getElementById("poisonOut");
          if (!btn || !out) return;
          btn.addEventListener("click", function () {
            var expectedEl = document.getElementById("poisonExpected");
            var receivedEl = document.getElementById("poisonReceived");
            var expected = expectedEl ? expectedEl.value.trim() : "";
            var received = receivedEl ? receivedEl.value.trim() : "";
            out.textContent = "";
            if (!expected || !received) {
              out.textContent = "Enter both addresses to compare them.";
              return;
            }
            var e = expected.toLowerCase();
            var r = received.toLowerCase();
            if (e === r) {
              out.textContent = "Same address, ignoring letter case. Still check the full address against your own record or address book.";
              return;
            }
            var n = Math.min(e.length, r.length);
            var prefix = 0;
            while (prefix < n && e.charAt(prefix) === r.charAt(prefix)) prefix++;
            var suffix = 0;
            while (suffix < n - prefix && e.charAt(e.length - 1 - suffix) === r.charAt(r.length - 1 - suffix)) suffix++;
            if (prefix >= 4 && suffix >= 4) {
              var p = document.createElement("p");
              p.style.margin = "0";
              p.style.fontWeight = "700";
              p.style.color = "var(--error)";
              p.textContent = "Lookalike ends, different middle.";
              out.appendChild(p);
              var detail = document.createElement("p");
              detail.style.margin = "6px 0 0";
              detail.textContent = "Both addresses start with " + expected.slice(0, prefix) + " and end with " + expected.slice(expected.length - suffix) + ". The middle differs. This is the pattern used in address poisoning. Do not use the received address. Check the full address or use an address book.";
              out.appendChild(detail);
            } else {
              out.textContent = "The addresses differ. Check the full address against your own record or address book before sending anything.";
            }
          });
        })();

        /* ── RECOVERY DRILLS (in-memory only) ───────────────────────────── */
        (function initRecoveryDrills() {
          var form = document.getElementById("recoveryDrillForm");
          var out = document.getElementById("recoveryDrillOut");
          if (!form || !out) return;
          form.addEventListener("submit", function (event) {
            event.preventDefault();
            var setupAnswers = { drillSetup1: "a", drillSetup2: "b" };
            var recoveryAnswers = { drillRecovery1: "b", drillRecovery2: "a" };
            var setupScore = 0;
            var recoveryScore = 0;
            Object.keys(setupAnswers).forEach(function (id) {
              var el = document.getElementById(id);
              if (el && el.value === setupAnswers[id]) setupScore++;
            });
            Object.keys(recoveryAnswers).forEach(function (id) {
              var el = document.getElementById(id);
              if (el && el.value === recoveryAnswers[id]) recoveryScore++;
            });
            out.textContent = "Setup score: " + setupScore + " / 2. Recovery score: " + recoveryScore + " / 2. Scores stay in memory and reset when the page reloads. Nothing is stored.";
          });
        })();
      });
    })();
