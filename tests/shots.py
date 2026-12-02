from playwright.sync_api import sync_playwright
URL = 'file:///workspace/colour-grade-site/index.html'
SRC='/workspace/photo-grade/src/'
ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--autoplay-policy=no-user-gesture-required']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS)
    # desktop
    pg = b.new_context(viewport={'width':1440,'height':900}).new_page(); pg.on('pageerror', lambda e: print('PAGEERR', e))
    pg.goto(URL); pg.wait_for_timeout(500); pg.screenshot(path='shots/desktop_01_empty.png')
    pg.set_input_files('#file', SRC+'plant_building_night.jpg'); pg.wait_for_timeout(3500)
    pg.evaluate("__cgs.selectPreset('dusk')"); pg.wait_for_timeout(800)
    pg.screenshot(path='shots/desktop_02_looks_dusk.png')
    pg.click('#tabs button[data-tab=adjust]'); pg.evaluate("document.querySelector('#sl-adjust input').value=0.2; document.querySelector('#sl-adjust input').dispatchEvent(new Event('input'))"); pg.wait_for_timeout(600)
    pg.screenshot(path='shots/desktop_03_adjust.png')
    pg.click('#tabs button[data-tab=sharpen]'); pg.wait_for_timeout(300); pg.click('#btnZoom'); pg.wait_for_timeout(1500)
    pg.screenshot(path='shots/desktop_04_sharpen_1to1.png')
    pg.click('#btnZoom'); pg.click('#tabs button[data-tab=export]'); pg.click('#btnExport'); pg.wait_for_selector('#result:not([hidden])', timeout=120000); pg.wait_for_timeout(300)
    pg.screenshot(path='shots/desktop_05_export_done.png')
    # desktop video
    pg.set_input_files('#file', '/workspace/colour-grade-site/tests/out/small_test.mp4'); pg.wait_for_timeout(3500)
    pg.evaluate("__cgs.selectPreset('natural')"); pg.click('#btnPlay'); pg.wait_for_timeout(1500)
    pg.screenshot(path='shots/desktop_06_video.png')
    # mobile
    ctx = b.new_context(**p.devices['iPhone 13'], accept_downloads=True)
    m = ctx.new_page(); m.on('pageerror', lambda e: print('PAGEERR', e))
    m.goto(URL); m.wait_for_timeout(500); m.screenshot(path='shots/mobile_01_empty.png')
    m.set_input_files('#file', SRC+'rickshaw_mirror.jpg'); m.wait_for_timeout(3500)
    m.evaluate("__cgs.selectPreset('street')"); m.wait_for_timeout(800); m.screenshot(path='shots/mobile_02_looks_street.png')
    m.evaluate("window.scrollTo(0,300)"); m.wait_for_timeout(300); m.click('#tabs button[data-tab=adjust]'); m.wait_for_timeout(300); m.screenshot(path='shots/mobile_03_adjust_scrolled.png')
    m.click('#tabs button[data-tab=sharpen]'); m.wait_for_timeout(300); m.screenshot(path='shots/mobile_04_sharpen.png')
    m.click('#tabs button[data-tab=export]'); m.click('#btnExport'); m.wait_for_selector('#result:not([hidden])', timeout=120000); m.wait_for_timeout(300); m.screenshot(path='shots/mobile_05_export_done.png')
    m.set_input_files('#file', '/workspace/colour-grade-site/tests/out/small_test.mp4'); m.wait_for_timeout(3500); m.screenshot(path='shots/mobile_06_video.png')
    b.close()
