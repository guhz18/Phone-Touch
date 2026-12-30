"""Pack a self-contained page. Standard library only, including on Windows."""
import base64
import json
from pathlib import Path

root = Path(__file__).resolve().parent
src = root / 'src'
out = root / 'dist'


def encode(file):
    return 'data:image/webp;base64,' + base64.b64encode(file.read_bytes()).decode('ascii')


def pack():
    assets = {}
    for file in sorted((root / 'assets').glob('*.height.webp')):
        name = file.name.split('.')[0]
        photo = file.with_name(name + '.webp')
        assets[name] = dict(photo=encode(photo), height=encode(file))
    assert len(assets) == 8
    page = (src / 'index.html').read_text('utf-8')
    page = page.replace('/* APP_STYLE */', (src / 'style.css').read_text('utf-8'))
    page = page.replace('/* ASSETS */', 'const CONNECT=null;const ASSETS=' + json.dumps(assets) + ';')
    for tag, script in [('HAPTICS', 'haptics.js'), ('APP', 'app.js')]:
        page = page.replace('/* ' + tag + ' */', (src / script).read_text('utf-8'))
    out.mkdir(exist_ok=True)
    target = out / 'PhoneTouch.html'
    target.write_bytes(page.encode('utf-8'))
    print(f'{target.name} {target.stat().st_size:,} bytes')


if __name__ == '__main__':
    pack()
