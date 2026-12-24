# Release checklist

A release is any change to `index.html`, `src/*.js`, `src/vendor/*`, or the
security posture documented in `SECURITY.md`. This is a browser-based tool with
no build step, so "release" means: make sure the artifacts you are about to push
are the ones you intend, then push a tag.

## Pre-release

1. **Run the full test suite.**
   `npm test` must end with `0 failed`. It runs the address vectors, the
   entropy lab, the brain wallet, the Key paths live values, the RNG
   fail-closed suite, the atomic swap and DEX labs, the Bitcoin transaction and
   mock-chain checks, the shared menu definition checks, and the asset drift
   guard.
2. **Verify vendored supply chain.**
   - `bash tools/verify-vendor.sh` re-checks the three copied vendors
     (ethers, qrcode, tweetnacl) against their pinned upstream SHA-384 hashes.
   - `bash tools/build-crypto.sh --check` proves `src/vendor/keysense-hashes.js`
     reproduces byte for byte from its pinned inputs.
   A mismatch means: either upstream rotated a file at the same URL, or the
   local copy changed. Understand which before shipping.
3. **Browser and release checks.** Run `npm run test:browser` with Chrome installed
   (or set `CHROME_BIN` to its executable). Run `npm run test:release`,
   `npm run test:readability` and `npm run test:viz`. Then open `index.html` and confirm:
   - Generate a 12-word and a 24-word seed; the seed bar updates.
   - Seed bar Hide masks the phrase, Show reveals it, Clear empties it and
     resets every derived result.
   - Derive an address on at least one EVM and one non-EVM chain (e.g. Ethereum
     preset and Bitcoin native) and confirm the result matches a wallet you
     trust.
   - The seed bar and results render correctly in both light and dark themes.
   - The Tools, Learning and Labs menu has the same groups, labels and active
     highlight on the main page, Wallet Lab, Transaction Lab and Protocol Lab,
     and its mobile collapse works on a narrow screen.
   - Vanity Lab and Brain Wallet Lab open from the Labs group, and a lab page can
     deep-link to an in-page tab on the main page.
4. **Check the drift guard.** `npm test` prints `self-test.html loads the same
   scripts as index.html`; if it reports drift, add the missing script tags to
   `test/self-test.html` before releasing.
5. **Confirm CI is green** on the branch: push and check the `ci` workflow. The
   weekly `vendor-check` job re-runs step 2 on a schedule, so an unreleased
   drift is caught within a week even if you miss it at release time.

## Public artifact and privacy

- `npm run package:site` creates a new public folder from `tools/site-files.json`.
  The default package is tracker-free. The offline pages keep `script-src 'self'`
  and `connect-src 'none'`; the separate Transaction Lab page has its own allowlisted
  `connect-src` for public RPC and fee hosts.
  Use `npm run package:site -- /tmp/keysense-hosted --hosted` only for the hosted
  website, never for downloadable offline archives. The hosted package adds only
  the Cloudflare Web Analytics CSP origins; it injects no script tag and needs no
  local settings file. After deployment, verify the hosted page has no CSP
  violations and that any Cloudflare beacon request is permitted. Deploy only that
  folder. Never deploy the checkout or ignored local files.
- Review `git status --short`, `git diff` and `git ls-files --cached --others --exclude-standard`, including new documents, for credentials,
  workstation paths and operational notes. Ignore rules do not remove tracked history.
- Never add ignored local material to a commit or tag. That includes `AGENTS.md`,
  `.progress/`, `.claude/`, `.code-review-graph/`, scratch reports and other local
  notes. Check the staged file list before every commit and push only tracked public
  files.
- Check upstream dependency advisories separately from byte verification.
- Review Git history separately from the current files. Removing text in a new commit
  does not remove it from older commits, tags or existing copies of the repository.
  Keep detailed findings outside the public checkout. If a real credential is found,
  revoke or rotate it before considering history cleanup. Rewriting published history
  requires a separate, coordinated decision because it changes commit identifiers and
  affects other contributors' copies.
- Test the deployed security headers and private-path denials in the deployment guide.
- Reader-session scores require real readers; automated checks are not comprehension evidence.

## Tag and announce

6. Bump the version in `package.json` if the change warrants it (matching the
   pattern in `CHANGELOG.md`).
7. Add a `CHANGELOG.md` entry describing what changed and why, with the
   security-relevant items called out.
8. Create a signed tag: `git tag -s vX.Y.Z -m "vX.Y.Z"` and push it with
   `git push origin vX.Y.Z`.
9. Write the release notes from the changelog entry. Mention any vector or
   security fix explicitly; link to `SECURITY.md` if the notes touch on
   trust or verification.

## Post-release

10. The scheduled `vendor-check` runs against the default branch, not a release tag.
    To verify a past release, check out its tag separately and rerun the vendor checks.
    Confirm scheduled checks stay green, and review upstream advisories separately.

## Hosted package

`npm run package:site -- /tmp/keysense-hosted --hosted` changes only the CSP in the
generated `index.html`: it permits scripts from static.cloudflareinsights.com and
connections to cloudflareinsights.com and the same-origin /cdn-cgi/rum endpoint.
No tracker script, notice or local configuration file is injected or read. The
default package and test pages stay tracker-free. Cloudflare Web Analytics only
runs if Cloudflare proxies the domain and injects its beacon; see
[docs/deploy/README.md](docs/deploy/README.md) and [PRIVACY.md](PRIVACY.md).
