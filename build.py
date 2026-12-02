from base64 import b64encode
from pathlib import Path
import re

root = Path(__file__).resolve().parent
source = root / 'src'
output = root / 'Tripdox.html'

def read(name):
    return (source / name).read_text(encoding='utf-8')

def image(name):
    data = b64encode((source / 'assets' / name).read_bytes()).decode()
    return ('data:image/jpeg;base64,' if name.endswith('.jpg') else 'data:image/png;base64,') + data

html = read('index.html')
html = re.sub(r'  <link rel="manifest"[^\n]+\n', '', html)
html = html.replace('  <meta name="theme-color" content="#ffffff">', '''  <meta name="theme-color" content="#ffffff">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">''')
for asset in ('icon-32.png', 'icon-180.png', 'icon-192.png', 'tripdox-wordmark.png'):
    html = html.replace('./assets/' + asset, image(asset))
html = html.replace('  <link rel="stylesheet" href="./styles.css">', '  <style>\n' + read('styles.css') + '  </style>')
html = html.replace('  <script type="module" src="./app.js"></script>\n', '')
store = read('store.js').replace('export ', '')
app = re.sub(r'^import \{.*?\} from \'\./store.js\';\n\n', '', read('app.js'), count=1, flags=re.S)
app = app.replace('let updateWaiting = false;\n', '')
app = app.replace('src="./assets/route-map.png"', 'src="${artwork}"')
app = re.sub(r'\n  if \(updateWaiting\) \{.*?\n  \}\n', '\n', app, count=1, flags=re.S)
app = app[:app.index('\nload();')] + 'load();\n'
app = app.replace('This browser does not report a storage estimate.', 'Browser storage limits vary.')
app = app.replace('Checking device storage…', 'Calculating saved data size…')
app = app.replace("${navigator.storage?.persist ? btn('Request persistent storage', 'persist') : ''}", '')
start = app.index('  Promise.resolve(navigator.storage?.estimate?.())')
end = app.index('\n}', start)
app = app[:start] + """  const bytes = estimateWorkspaceSize(workspace);
  document.querySelector('#storage-estimate').textContent =
    'Saved workspace size: approximately ' + Math.max(1, Math.ceil(bytes / 1024)) + ' KB.';""" + app[end:]
start = app.index("    case 'persist':")
end = app.index("    case 'delete-all':", start)
app = app[:start] + app[end:]
app = app.replace('Allow site storage in your browser and try opening your workspace again.',
                  'Open this file in a regular Chrome window with browser storage enabled, then try again.')
app = app.replace("Your trips and insurance details stay in this browser. Clearing browser data or switching devices can remove access to them. Keep a backup somewhere private.",
                  "Your trips and insurance details are saved in this browser profile. Export a backup before moving the file, changing browsers, or clearing browser data.")
app = app.replace("const refreshChannel = 'BroadcastChannel' in window ? new BroadcastChannel('travelshield-changes') : null;",
                  """const refreshChannel = (() => {
  try { return new BroadcastChannel('travelshield-changes'); }
  catch { return null; }
})();""")
js = "'use strict';\n\n" + store + "\n" + read('travel-data.js') + "\n" + read('travel-tools.js') + "\nconst artwork = '" + image('board-map.png') + "';\n\n" + app
assert '</script' not in js.lower()
license_notice = '<!--\n' + (root / 'LICENSE').read_text(encoding='utf-8') + '-->\n'
html = html.replace('<!doctype html>\n', '<!doctype html>\n' + license_notice, 1)
output.write_text(html.replace('</body>', '  <script>\n' + js + '  </script>\n</body>'), encoding='utf-8')
