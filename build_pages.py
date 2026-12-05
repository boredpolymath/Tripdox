"""Stage the installable app for GitHub Pages."""
import hashlib
import json
from pathlib import Path
import shutil
from urllib.parse import urljoin

from build import app_html

root = Path(__file__).resolve().parent
site = root / '_site'
app = site / 'app'
source = root / 'src'

(app / 'assets').mkdir(parents=True, exist_ok=True)
shutil.copyfile(root / 'docs/index.html', site / 'index.html')
for name in ('icon-180.png', 'icon-192.png', 'icon-512.png'):
    shutil.copyfile(source / 'assets' / name, app / 'assets' / name)
shutil.copyfile(root / 'docs/app/install.js', app / 'install.js')
for name in ('analytics.js', 'analytics.css'):
    shutil.copyfile(root / 'docs/app' / name, app / name)

manifest = json.loads((source / 'manifest.webmanifest').read_text(encoding='utf-8'))
app_url = 'https://boredpolymath.github.io/Tripdox/app/'
origin = 'https://boredpolymath.github.io/'
manifest_url = urljoin(app_url, 'manifest.webmanifest')
if (manifest.get('id') != '/Tripdox/app/' or urljoin(origin, manifest['id']) != app_url
        or any(urljoin(manifest_url, manifest.get(key, '')) != app_url for key in ('start_url', 'scope'))):
    raise SystemExit('Tripdox must keep its own install ID, start URL, and scope under /Tripdox/app/.')
manifest['icons'][1]['purpose'] = 'any'
(app / 'manifest.webmanifest').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')

html = app_html
html = html.replace("script-src 'unsafe-inline';", "script-src 'self' 'unsafe-inline'; manifest-src 'self'; worker-src 'self'; frame-src https://boredpolymath-analytics-bridge.boredpolymathstudios.chatgpt.site;")
html = html.replace("style-src 'unsafe-inline';", "style-src 'self' 'unsafe-inline';")
html = html.replace('img-src data: blob:;', "img-src 'self' data: blob:;")
apple_icon = next(line for line in html.splitlines() if 'rel="apple-touch-icon"' in line)
html = html.replace(apple_icon, '  <link rel="apple-touch-icon" sizes="180x180" href="./assets/icon-180.png">')
html = html.replace('</head>', '  <link rel="manifest" href="./manifest.webmanifest">\n'
                    '  <link rel="stylesheet" href="./analytics.css">\n'
                    '  <script src="./analytics.js" data-app="Tripdox" data-bridge-url="https://boredpolymath-analytics-bridge.boredpolymathstudios.chatgpt.site/gtm-bridge" defer></script>\n'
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
