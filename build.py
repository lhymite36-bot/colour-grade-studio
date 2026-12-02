#!/usr/bin/env python3
"""Builds the single self-contained index.html (inline CSS/JS, LUTs embedded from luts/*.cube)."""
import base64, struct, pathlib, re
root = pathlib.Path(__file__).resolve().parent
src = root / 'src'
def parse_cube(path):
    size = 0; vals = []
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith('#'): continue
        p = line.split()
        if p[0] == 'LUT_3D_SIZE': size = int(p[1])
        elif re.match(r'^[-+0-9.]', line): vals += [float(p[0]), float(p[1]), float(p[2])]
    assert size and len(vals) == size**3 * 3, path
    return size, vals
luts = {}
for f in sorted((root / 'luts').glob('*.cube')):
    size, vals = parse_cube(f)
    raw = b''.join(struct.pack('<H', max(0, min(65535, round(v * 65535)))) for v in vals)
    luts[f.stem] = (size, base64.b64encode(raw).decode())
lut_js = 'const EMBEDDED_LUTS = {' + ','.join(f'"{k}":{{size:{s},b64:"{b}"}}' for k, (s, b) in luts.items()) + '};\n'
js = '\n'.join((src / n).read_text() for n in ['shaders.js', 'presets.js', 'lut.js', 'app.js'])
html = (src / 'index.html').read_text()
html = html.replace('/*__CSS__*/', (src / 'style.css').read_text())
html = html.replace('/*__JS__*/', lut_js + js)
(root / 'index.html').write_text(html)
print('index.html', len(html) // 1024, 'KB')
