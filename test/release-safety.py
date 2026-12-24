"""Check the release boundary and vendor verifier without network or real secrets."""
import importlib.util
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import urllib.request
import urllib.error

ROOT = Path(__file__).resolve().parent.parent
FILES = json.loads((ROOT / 'tools/site-files.json').read_text())

def run(*args, cwd=ROOT, env=None):
    return subprocess.run(args, cwd=cwd, env=env, capture_output=True, text=True)

with tempfile.TemporaryDirectory(prefix='keysense-release-') as temp:
    temp = Path(temp)
    source = temp / 'checkout'
    for name in FILES + ['tools/package-site.js', 'tools/site-files.json']:
        target = source / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(ROOT / name, target)
    (source / '.env').write_text('TEST_ONLY=not-a-real-secret')
    (source / 'private').mkdir(exist_ok=True)
    (source / 'private/note.txt').write_text('private test sentinel')
    output = temp / 'release'
    result = run('node', str(source / 'tools/package-site.js'), str(output))
    assert result.returncode == 0, result.stderr
    actual = sorted(str(p.relative_to(output)) for p in output.rglob('*') if p.is_file())
    assert actual == sorted(FILES), actual
    assert run('node', str(source / 'tools/package-site.js'), str(output)).returncode != 0
    page = source / 'index.html'
    original_page = page.read_text()
    page.write_text(original_page + '<script src="./src/unreviewed.js"></script>')
    assert run('node', str(source / 'tools/package-site.js'), str(temp / 'unlisted')).returncode != 0
    assert not (temp / 'unlisted').exists()
    page.write_text(original_page.replace('</head>', "<link rel='stylesheet' href='./src/unreviewed.css'>\n</head>"))
    assert run('node', str(source / 'tools/package-site.js'), str(temp / 'unlisted-single')).returncode != 0
    assert not (temp / 'unlisted-single').exists()
    page.write_text(original_page)
    # Default package is tracker-free and keeps the strict CSP.
    original_page = page.read_text()
    default_html = (output / 'index.html').read_text()
    assert "script-src 'self';" in default_html
    assert "connect-src 'none';" in default_html
    assert 'cloudflareinsights' not in default_html
    assert 'stats.withkeshav.com' not in default_html
    assert 'InsightFlare' not in default_html
    # New lab pages: offline pages stay connect-src none; the network page
    # allows only the explicit RPC and fee hosts, with no remote scripts.
    for name in ['labs/wallet-lab.html', 'labs/simulators.html']:
        lab_html = (output / name).read_text()
        assert "default-src 'none';" in lab_html, name
        assert "script-src 'self';" in lab_html, name
        assert "connect-src 'none';" in lab_html, name
    tx_html = (output / 'labs/transactions.html').read_text()
    assert "default-src 'none';" in tx_html
    assert "script-src 'self';" in tx_html
    assert 'connect-src https://mempool.space https://ethereum-rpc.publicnode.com https://ethereum-sepolia-rpc.publicnode.com https://api.mainnet-beta.solana.com https://api.devnet.solana.com;' in tx_html
    assert 'connect-src https://mempool.space https://blockstream.info' not in tx_html
    assert 'https://blockstream.info' not in tx_html
    for forbidden in ['stats.withkeshav.com', 'InsightFlare', 'unsafe-eval']:
        assert forbidden not in tx_html, forbidden
    for name in ['labs/wallet-lab.html', 'labs/transactions.html', 'labs/simulators.html']:
        page_html = (output / name).read_text()
        for groups in re.findall(r'<script\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))', page_html, re.I):
            src = next(g for g in groups if g)
            assert src.startswith('./src/') or src.startswith('../src/'), (name, src)
        assert not re.search(r'(?:src|href)="https?://', page_html), name
    # Hosted mode adds only the Cloudflare Web Analytics CSP origins. No local
    # analytics settings file and no injected script or notice exist any more.
    hosted = temp / 'hosted'
    result = run('node', str(source / 'tools/package-site.js'), str(hosted), '--hosted')
    assert result.returncode == 0, result.stderr
    assert sorted(str(p.relative_to(hosted)) for p in hosted.rglob('*') if p.is_file()) == sorted(FILES)
    for name in ['labs/wallet-lab.html', 'labs/transactions.html', 'labs/simulators.html']:
        assert (hosted / name).read_text() == (output / name).read_text(), name + ' must not get hosted analytics CSP'
    hosted_html = (hosted / 'index.html').read_text()
    assert "script-src 'self' https://static.cloudflareinsights.com;" in hosted_html
    assert "connect-src 'self' https://cloudflareinsights.com;" in hosted_html
    assert 'id="analyticsNotice"' not in hosted_html
    for forbidden in ['stats.withkeshav.com', 'InsightFlare', 'insightflare']:
        assert forbidden not in hosted_html
    remote_scripts = re.findall(r'<script\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))', hosted_html, re.I)
    for groups in remote_scripts:
        src = next(g for g in groups if g)
        assert src.startswith('./src/'), src
    assert re.findall(r'<script[^>]+src="(\./[^"]+)"', hosted_html) == re.findall(r'<script[^>]+src="(\./[^"]+)"', original_page)
    assert page.read_text() == original_page
    # Any non-local script form must be refused before creating an output.
    for idx, tag in enumerate([
        '<script defer src="https://evil.example/x.js"></script>',
        '<script src="//evil.example/x.js"></script>',
        '<script src=https://evil.example/x.js></script>',
        "<script src = 'https://evil.example/x.js'></script>",
    ]):
        page.write_text(original_page.replace('</head>', tag + '</head>'))
        dest = temp / ('bad-hosted-' + str(idx))
        assert run('node', str(source / 'tools/package-site.js'), str(dest), '--hosted').returncode != 0, tag
        assert not dest.exists()
        dest_default = temp / ('bad-default-' + str(idx))
        assert run('node', str(source / 'tools/package-site.js'), str(dest_default)).returncode != 0, tag
        assert not dest_default.exists()
    page.write_text(original_page)
    print('PASS hosted mode is Cloudflare-CSP-only with no injected tracker; default package is tracker-free')
    victim = source / 'src/styles.css'
    victim.unlink()
    victim.symlink_to(source / 'private/note.txt')
    assert run('node', str(source / 'tools/package-site.js'), str(temp / 'bad-release')).returncode != 0
    assert not (temp / 'bad-release').exists()
    print('PASS release includes only approved files; rejects overwrite and symlinks')

    # Mock downloads from pristine copies, then alter local and remote bytes separately.
    fixture = temp / 'vendors'
    (fixture / 'tools').mkdir(parents=True)
    (fixture / 'src/vendor').mkdir(parents=True)
    (fixture / 'upstream').mkdir()
    (fixture / 'bin').mkdir()
    shutil.copy(ROOT / 'tools/verify-vendor.sh', fixture / 'tools')
    for name in ['ethers-5.8.0.umd.min.js', 'qrcode-1.5.1.min.js', 'tweetnacl-1.0.3-nacl-fast.min.js']:
        shutil.copy(ROOT / 'src/vendor' / name, fixture / 'src/vendor')
        shutil.copy(ROOT / 'src/vendor' / name, fixture / 'upstream')
    mock = fixture / 'bin/curl'
    mock.write_text('''#!/usr/bin/env python3
import sys, os, pathlib
if os.environ.get('FAIL_FETCH'): sys.exit(22)
u=sys.argv[-1]
n='ethers-5.8.0.umd.min.js' if 'ethers' in u else 'qrcode-1.5.1.min.js' if 'qrcode' in u else 'tweetnacl-1.0.3-nacl-fast.min.js'
sys.stdout.buffer.write((pathlib.Path(os.environ['FIXTURE'])/n).read_bytes())
''')
    mock.chmod(0o755)
    env = dict(os.environ, PATH=str(fixture / 'bin') + os.pathsep + os.environ['PATH'], FIXTURE=str(fixture / 'upstream'))
    def verify(expected, message, extra=None):
        r = run('bash', str(fixture / 'tools/verify-vendor.sh'), env=env | (extra or {}))
        assert r.returncode == expected and message in r.stdout, (r.stdout, r.stderr)
    verify(0, 'All copied vendor')
    local = fixture / 'src/vendor/ethers-5.8.0.umd.min.js'
    original = local.read_bytes()
    local.write_bytes(original + b'\n')
    verify(1, 'LOCAL MISMATCH')
    local.unlink()
    verify(1, 'MISSING')
    local.write_bytes(original)
    remote = fixture / 'upstream/ethers-5.8.0.umd.min.js'
    remote.write_bytes(original + b'\n')
    verify(1, 'UPSTREAM MISMATCH')
    remote.write_bytes(original)
    verify(1, 'DOWNLOAD FAILED', {'FAIL_FETCH': '1'})
    print('PASS vendor verifier rejects missing, altered and unavailable inputs')

spec = importlib.util.spec_from_file_location('preview', ROOT / 'tools/devserver.py')
preview = importlib.util.module_from_spec(spec)
spec.loader.exec_module(preview)
class Quiet(preview.NoCacheHandler):
    def log_message(self, *args): pass
server = preview.ThreadingHTTPServer(('127.0.0.1', 0), Quiet)
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    for name in ['/index.html', '/src/main.js', '/test/self-test.html']:
        with urllib.request.urlopen('http://127.0.0.1:' + str(server.server_port) + name) as r:
            assert r.status == 200 and r.headers['X-Frame-Options'] == 'DENY'
            r.read()
    for name in ['/.git/HEAD', '/.env', '/AGENTS.md', '/private/note.txt', '/tools/site-files.json', '/src/', '/%2eenv', '/../.git/HEAD']:
        try:
            urllib.request.urlopen('http://127.0.0.1:' + str(server.server_port) + name)
            raise AssertionError('Private path served: ' + name)
        except urllib.error.HTTPError as e:
            assert e.code == 404
finally:
    server.shutdown()
    server.server_close()
print('PASS preview blocks private paths and directory listings')

for name in ['artifacts/private/note.txt', 'private/session.json', '.codex/state.json', '.env', '.env.production', 'wallet.keystore', 'test-results/report.json', 'dist/index.html']:
    assert run('git', 'check-ignore', '-q', name).returncode == 0, name
for name in ['.env.example', 'test/vectors.js', 'docs/learn-research/README.md', 'package-lock.json']:
    assert run('git', 'check-ignore', '-q', name).returncode == 1, name
print('PASS ignore rules protect private files without hiding public fixtures or lockfiles')
