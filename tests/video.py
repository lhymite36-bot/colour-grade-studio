import time
from playwright.sync_api import sync_playwright
URL = 'file:///workspace/colour-grade-site/index.html'
ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--autoplay-policy=no-user-gesture-required']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS)
    c = b.new_context(viewport={'width':1366,'height':820}, accept_downloads=True)
    pg = c.new_page(); pg.on('pageerror', lambda e: print('PAGEERR', e)); pg.on('console', lambda m: print('CONSOLE', m.type, m.text) if m.type=='error' else None)
    pg.goto(URL)
    pg.set_input_files('#file', __import__('sys').argv[1]); pg.wait_for_timeout(3000)
    pg.evaluate("__cgs.selectPreset('natural')")
    pg.click('#btnPlay'); pg.wait_for_timeout(1500)
    pg.screenshot(path='tests/shots/video_desktop.png')
    pg.click('#btnPlay')
    pg.click('#tabs button[data-tab=export]')
    print(pg.inner_text('#vidWarn'), '|', pg.evaluate("[...document.querySelectorAll('#vidFmt option')].map(o=>o.textContent)"))
    t=time.time(); pg.click('#btnExportV')
    pg.wait_for_selector('#result:not([hidden])', timeout=120000)
    print('export took', round(time.time()-t,1),'s', pg.inner_text('#resName'), pg.inner_text('#resMeta'))
    with pg.expect_download() as d: pg.evaluate("document.querySelector('#btnDl').click()")
    name=d.value.suggested_filename; d.value.save_as('tests/out/'+name); print('saved',name)
    pg.screenshot(path='tests/shots/video_done.png')
    b.close()
