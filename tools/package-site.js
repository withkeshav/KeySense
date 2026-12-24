/* Copy a reviewed allowlist into a new release folder. Never copy a checkout. */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const files = require('./site-files.json');
// A new page asset must be deliberately added to the public manifest.
const htmlPages = files.filter(name => /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.html$/.test(name));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const pageName of htmlPages) {
  const pageHtml = fs.readFileSync(path.join(root, pageName), 'utf8');
  const pageDir = path.posix.dirname(pageName) === '.' ? '' : path.posix.dirname(pageName);
  // Check local src/href references in all quote styles, resolved relative to this page.
  const refAttrRe = /\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  for (const match of pageHtml.matchAll(refAttrRe)) {
    const ref = match[1] || match[2] || match[3] || '';
    if (!ref.startsWith('./') && !ref.startsWith('../')) continue;
    const local = ref.split(/[?#]/)[0];
    const resolved = path.posix.normalize(path.posix.join(pageDir, local));
    if (resolved.startsWith('..') || !files.includes(resolved)) {
      throw new Error(pageName + ' references an unlisted release file: ' + local);
    }
  }
  // Every executable script must be local. Catch quoted, unquoted and spaced forms;
  // remote scripts are never injected by this packager.
  const scriptSrcRe = /<script\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  for (const match of pageHtml.matchAll(scriptSrcRe)) {
    const src = match[1] || match[2] || match[3] || '';
    if (!src.startsWith('./') && !src.startsWith('../')) {
      throw new Error(pageName + ' references a non-local script source: ' + src);
    }
  }
}
const args = process.argv.slice(2);
const hosted = args.includes('--hosted');
const destinations = args.filter(arg => arg !== '--hosted');
if (destinations.length > 1 || destinations.some(arg => arg.startsWith('--'))) {
  throw new Error('Usage: node tools/package-site.js [output] [--hosted]');
}
// Hosted mode only allows Cloudflare Web Analytics if Cloudflare injects its
// beacon at the edge. There is no local analytics config and no injected tag.
let releaseHtml = html;
if (hosted) {
  const scriptPolicy = "script-src 'self';";
  const connectPolicy = "connect-src 'none';";
  if (!html.includes(scriptPolicy) || !html.includes(connectPolicy) || !html.includes('</head>')) {
    throw new Error('Review the document head and CSP before enabling the hosted CSP.');
  }
  releaseHtml = html
    .replace(scriptPolicy, "script-src 'self' https://static.cloudflareinsights.com;")
    .replace(connectPolicy, "connect-src 'self' https://cloudflareinsights.com;")
    .replace(/  <!-- A meta CSP[\s\S]*?-->/, '  <!-- Hosted CSP: allow Cloudflare Web Analytics if the host injects its beacon. No other remote scripts are allowed. -->');
}
const output = path.resolve(destinations[0] || path.join(root, 'dist'));
if (fs.existsSync(output)) throw new Error('Output already exists. Choose a new release directory.');
if (root === output || root.startsWith(output + path.sep)) throw new Error('Output cannot contain the checkout.');
for (const name of files) {
  if (!/^[a-zA-Z0-9_./-]+$/.test(name) || name.split('/').some(p => !p || p.startsWith('.'))) {
    throw new Error('Unsafe release path: ' + name);
  }
  let source = root;
  for (const component of name.split('/')) {
    source = path.join(source, component);
    if (fs.lstatSync(source).isSymbolicLink()) throw new Error('Release inputs cannot be symlinks: ' + name);
  }
  if (!fs.statSync(source).isFile()) throw new Error('Missing release file: ' + name);
}
// Validate everything before creating output; never delete or overwrite a prior release.
fs.mkdirSync(output, {recursive: true});
for (const name of files) {
  const target = path.join(output, name);
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.copyFileSync(path.join(root, name), target, fs.constants.COPYFILE_EXCL);
}
if (hosted) fs.writeFileSync(path.join(output, 'index.html'), releaseHtml);
console.log('Packaged ' + files.length + ' approved public files' + (hosted ? ' (hosted CSP).' : '.'));
