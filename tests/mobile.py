from playwright.sync_api import sync_playwright
URL = 'file:///workspace/colour-grade-site/index.html'
ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS)
    c = b.new_context(**p.devices['iPhone 13'])
    pg = c.new_page(); pg.on('pageerror', lambda e: print('PAGEERR', e)); pg.goto(URL); pg.wait_for_timeout(600)
    pg.screenshot(path='tests/shots/mobile_empty.png')
    pg.set_input_files('#file', '/workspace/photo-grade/src/rickshaw_mirror.jpg'); pg.wait_for_timeout(3500)
    pg.screenshot(path='tests/shots/mobile_loaded.png')
    print(pg.evaluate('[innerWidth,innerHeight,document.documentElement.scrollWidth,visualViewport.scale,devicePixelRatio,document.querySelector("#app").getBoundingClientRect().width,document.querySelector("#frame").getBoundingClientRect().width]'))
    b.close()
