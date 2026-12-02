import sys, asyncio
from playwright.sync_api import sync_playwright
URL = 'file:///workspace/colour-grade-site/index.html'
SRC = '/workspace/photo-grade/src/'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
        args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required','--no-sandbox'])
    pg = b.new_page(viewport={'width':1366,'height':820})
    logs=[]
    pg.on('console', lambda m: logs.append(m.type+': '+m.text))
    pg.on('pageerror', lambda e: logs.append('PAGEERR: '+str(e)))
    pg.goto(URL)
    pg.wait_for_timeout(500)
    pg.screenshot(path='tests/shots/empty_desktop.png')
    pg.set_input_files('#file', SRC+'rickshaw_mirror.jpg')
    pg.wait_for_timeout(4000)
    pg.screenshot(path='tests/shots/desktop_loaded.png')
    print('\n'.join(logs[:20]))
    print(pg.evaluate('({f:__cgs.HAS_FLOAT,max:__cgs.MAX_TEX})'))
    b.close()
