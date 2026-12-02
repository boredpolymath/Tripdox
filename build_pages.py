"""Stage the GitHub Pages download and installable app."""
import hashlib
import json
from pathlib import Path
import shutil

root = Path(__file__).resolve().parent
site = root / '_site'
app = site / 'app'
source = root / 'src'
standalone = root / 'Tripdox.html'

(app / 'assets').mkdir(parents=True, exist_ok=True)
shutil.copyfile(root / 'docs/index.html', site / 'index.html')
shutil.copyfile(standalone, site / standalone.name)
for name in ('icon-180.png', 'icon-192.png', 'icon-512.png'):
    shutil.copyfile(source / 'assets' / name, app / 'assets' / name)
shutil.copyfile(root / 'docs/app/install.js', app / 'install.js')

manifest = json.loads((source / 'manifest.webmanifest').read_text(encoding='utf-8'))
manifest['icons'][1]['purpose'] = 'any'
(app / 'manifest.webmanifest').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')

html = standalone.read_text(encoding='utf-8')
html = html.replace("script-src 'unsafe-inline';", "script-src 'self' 'unsafe-inline'; manifest-src 'self'; worker-src 'self';")
html = html.replace('img-src data: blob:;', "img-src 'self' data: blob:;")
apple_icon = next(line for line in html.splitlines() if 'rel="apple-touch-icon"' in line)
html = html.replace(apple_icon, '  <link rel="apple-touch-icon" sizes="180x180" href="./assets/icon-180.png">')
html = html.replace('</head>', '  <link rel="manifest" href="./manifest.webmanifest">\n'
                    '  <script src="./install.js" defer></script>\n</head>', 1)
html = html.replace('<nav aria-label="Main navigation">', '<nav aria-label="Main navigation">\n'
                    '        <button class="button small" type="button" id="install-tripdox" hidden>Install</button>', 1)
html = html.replace('Open this file in a regular Chrome window with browser storage enabled, then try again.',
                    'Enable browser storage for this site, then try again.')
(app / 'index.html').write_text(html, encoding='utf-8')

worker = (root / 'docs/app/sw.js').read_text(encoding='utf-8')
digest = hashlib.sha256(worker.encode())
for path in sorted(app.rglob('*')):
    if path.is_file() and path.name != 'sw.js':
        digest.update(path.read_bytes())
(app / 'sw.js').write_text(worker.replace('__BUILD_ID__', digest.hexdigest()[:16]), encoding='utf-8')
