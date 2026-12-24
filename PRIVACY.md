# Privacy Policy

Last updated: 2026-12-24

This policy describes the KeySense app and its hosted site, maintained by Keshav
Maheshwari. It does not promise privacy on a compromised browser or device.

## Wallet inputs and learning

The app processes seed words, passphrases, keys and addresses locally. Its own code
does not upload those values or create user accounts. The hosted site may load
Cloudflare Web Analytics if Cloudflare injects its beacon, as described below; that
remote script runs with access to the page, including its inputs. The wallet course
stores completion ticks in browser localStorage under `keysense-course-progress-v1`.
The value is a JSON list of lesson IDs only; it stores no answers, scores, seed
phrases, keys or addresses. Use the Clear progress button on the wallet course page
or clear site data to remove it. Recovery drills, Recovery Detective, restore
practice, address decoder, Path Puzzle, Address and Signing Lab and Simulators keep
their state in memory and do not save scores or inputs. Address and Signing Lab
accepts a private key only on its offline page and uses it locally to derive addresses
or sign Bitcoin, EVM and Solana transactions; it is never sent or stored. The shared navigation is local code, makes no
network requests and uses the theme preference. Only the light/dark theme preference
(`hd-tool-theme`) and the course lesson-ID progress list
(`keysense-course-progress-v1`) are stored in browser localStorage, until you clear
site data or use Clear progress. The app does not set cookies.

The separate Transaction Lab does not accept private keys or seed phrases. Its page
contacts a provider only after you click a button: mempool.space for Bitcoin UTXOs,
fee estimates and raw transaction broadcast; a public EVM RPC for signed EVM
transaction broadcast; a public Solana RPC for signed Solana transaction broadcast; or
external explorer pages you open. An address you fetch, your IP address and browser
connection metadata are visible to mempool.space. A signed transaction you broadcast
is public chain data and is visible to the selected RPC, explorer or network. Signed
transactions are never broadcast automatically. UTXO values and fee suggestions from
mempool.space are provider data and are not independently verified; confirm them in an
independent node or explorer before using real funds.

The page restricts network connections with its content security policy. That is a
layer of protection, not a guarantee: navigation, extensions, compromised software,
clipboard tools and other device features can expose data. Never use a real wallet
backup in this educational tool. See [SECURITY.md](SECURITY.md).

## Hosted-release Cloudflare Web Analytics

The default package, repository copies and release downloads contain no tracker
tag. The offline pages keep `script-src 'self'` and `connect-src 'none'`, and the
hosted package adds Cloudflare Web Analytics CSP allowances only to the main
`index.html`; the separate lab pages keep their own strict CSP. The offline pages
remain tracker-free and block an injected beacon if the download is ever served
behind Cloudflare.

The hosted package for keysense.withkeshav.com adds only the Content-Security-Policy
allowances needed for Cloudflare Web Analytics: scripts from
static.cloudflareinsights.com and connections to cloudflareinsights.com and the
same-origin /cdn-cgi/rum endpoint. No tracker script or visitor ID is added by
KeySense packaging, and no local analytics settings file is used or packaged. The
beacon appears only if Cloudflare proxies the domain and Web Analytics is enabled
in the Cloudflare zone; that hosting configuration is outside this repository.

Cloudflare describes Web Analytics as cookieless. When its beacon runs, the
browser loads that remote script and sends page-view and performance measurements
to Cloudflare or its same-origin endpoint. Connection metadata such as IP address,
browser details and requested URL is also visible to Cloudflare and the hosting
provider. KeySense does not call any custom-event or identify API, and its own
code does not read or submit seed fields, passphrases, keys, addresses, quiz
answers or generated results. Cloudflare's current beacon behaviour should be
checked against its documentation and its processing and retention terms have
not been independently verified here.

Remote JavaScript runs with access to the page, including its inputs. This is an
additional trust dependency; cookieless measurement does not isolate it from
wallet data, and the remote script can change independently of this repository.
Use a default download with the network disconnected for offline learning.

## Hosting and external services

Opening the hosted site sends requests to the hosting provider and Cloudflare,
which delivers and protects the site. Requests may reveal IP address, time,
requested file, browser details and other connection metadata. These systems may
process logs or security reports to operate the service and detect abuse. They do
not receive wallet inputs from the offline pages through the app's intended
operation. The Transaction Lab additionally contacts mempool.space, publicnode RPC,
Solana public RPC and explorer sites only when you use its buttons. Their privacy
policies, retention periods and availability are outside this repository and have
not been independently verified. Use testnet or public examples and never put a
secret in a transaction or address field.

The origin web logs are configured for daily rotation with 14 rotated files.
This is a rotation setting, not a guarantee that every copy is deleted within
14 days. Provider logs, backups and Cloudflare records may have separate retention.
Their complete retention periods have not been independently verified. We do not
claim that hosted visits are anonymous or that no personal data is processed.

Source links and links to GitHub or the maintainer's website open external services.
Those services receive normal navigation data and apply their own privacy policies.
GitHub issues and comments are public. Deleting a post does not guarantee removal
from caches, notifications, backups or other people's copies. Do not post secrets.

## Copying and printing

Copying sends the selected data to your device clipboard. Clipboard history, sync
and other apps may retain it. Printing sends output to the browser and print system.
Printers, print servers, saved PDFs, cloud print services and photographs may keep
copies. The printed QR code contains the address, not the seed or private key.
The written seed and private key on the sheet remain secret material.

Clear removes the app's displayed results and print data. Closing the tab ends the
normal app session. A private key or signing request entered in Address and Signing Lab for Bitcoin, EVM or Solana remains
in page memory until you clear it or leave the page. Neither Clear nor closing the
tab securely erases device memory, screenshots, clipboard history, print jobs, saved
files or backups. If you copy a signed transaction or a request, clipboard history
and other apps may retain it.

## Learning research

Automated readability checks inspect lesson text, not users. The optional local
reader-session page does not submit answers. If a person facilitates a study, they
must explain what notes they will keep, why, for how long and how to withdraw before
collecting answers. Publish only consented, de-identified results. No completed
reader study or measured learning gain is claimed for this release.

## Your choices and contact

Use a complete local copy without network access to avoid hosted-site requests
while using it. Downloading the copy still involves a request. Clear site data to
remove the theme preference and clear course progress with Clear progress or site data. Use only public or disposable examples, including
when teaching children or sharing a screen.

Raise non-sensitive privacy questions through the
[project issue tracker](https://github.com/withkeshav/KeySense/issues). For sensitive
security reports, follow [SECURITY.md](SECURITY.md). Do not include a seed, private
key or other private data in a public issue. Applicable privacy rights depend on
your location and the processing involved; this notice does not waive them.

Material changes to this policy are recorded in [CHANGELOG.md](https://github.com/withkeshav/KeySense/blob/master/CHANGELOG.md).
