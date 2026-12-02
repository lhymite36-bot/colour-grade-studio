import base64, sys
from playwright.sync_api import sync_playwright
URL = 'file:///workspace/colour-grade-site/index.html'
SRC = '/workspace/photo-grade/src/'
names = ['rickshaw_mirror','plant_leaves','plant_leaf_closeup','plant_building_night']
presets = ['orig','natural','street','lush','dusk','lut_teal','lut_moody','lut_golden']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
        args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'])
    pg = b.new_page(viewport={'width':1366,'height':820})
    logs=[]
    pg.on('console', lambda m: logs.append(m.type+': '+m.text) if m.type in('error','warning') else None)
    pg.on('pageerror', lambda e: logs.append('PAGEERR: '+str(e)))
    pg.goto(URL)
    for n in names:
        pg.set_input_files('#file', SRC+n+'.jpg'); pg.wait_for_timeout(2500)
        pg.evaluate("__cgs.S.sharp.amount=0; __cgs.S.sharp.clarity=0")
        for pr in presets:
            pg.evaluate(f"__cgs.selectPreset('{pr}'); __cgs.S.sharp.amount=0; __cgs.S.sharp.clarity=0; __cgs.S.glow=__cgs.presets.find(x=>x.id=='{pr}').glow||0; __cgs.schedule()")
            pg.wait_for_timeout(500)
            d = pg.evaluate("document.querySelector('#cGraded').toDataURL('image/png')")
            open(f'tests/out/{n}__{pr}.png','wb').write(base64.b64decode(d.split(',')[1]))
    print('\n'.join(logs[:10])); b.close()
