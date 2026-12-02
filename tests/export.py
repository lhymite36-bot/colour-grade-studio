import sys, time, json
from playwright.sync_api import sync_playwright
URL = 'file:///workspace/colour-grade-site/index.html'
SRC = '/workspace/photo-grade/src/'
ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']
jobs = json.loads(sys.argv[1])  # list of [mode, image, preset, sharpJS, outname]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS)
    ctxs = {'desktop': b.new_context(viewport={'width':1366,'height':820}, accept_downloads=True),
            'mobile': b.new_context(**p.devices['iPhone 13'], accept_downloads=True)}
    pages = {}
    for mode,img,preset,sharp,out in jobs:
        if mode not in pages:
            pg = ctxs[mode].new_page(); pg.on('pageerror', lambda e: print('PAGEERR', e)); pg.goto(URL); pages[mode]=pg
        pg = pages[mode]
        t=time.time()
        pg.set_input_files('#file', SRC+img+'.jpg'); pg.wait_for_timeout(2500)
        pg.evaluate(f"__cgs.selectPreset('{preset}'); Object.assign(__cgs.S.sharp, {sharp}); __cgs.schedule()")
        pg.click('#tabs button[data-tab=export]')
        pg.click('#btnExport')
        pg.wait_for_selector('#result:not([hidden])', timeout=240000)
        print(mode,preset,sharp,pg.inner_text('#resMeta'), pg.inner_text('#exNote'), round(time.time()-t,1),'s')
        with pg.expect_download() as d: pg.evaluate("document.querySelector('#btnDl').click()")
        d.value.save_as('tests/out/'+out)
    b.close()
