import sys, json, time
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'file:///workspace/colour-grade-site/index.html'
RUNS = int(sys.argv[2]) if len(sys.argv) > 2 else 2
THROTTLE = float(sys.argv[3]) if len(sys.argv) > 3 else 1
CLIPS = [('reel 1080x1920 H.264 35s','/workspace/reels/gpt-lost-the-plot-v3.mp4'),
         ('4K H.264 30s 28Mbps','/workspace/colour-grade-site/tests/clips/big4k_h264.mp4'),
         ('HEVC .mov 1080p 20s','/workspace/colour-grade-site/tests/clips/hevc_1080.mov')]
ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--autoplay-policy=no-user-gesture-required']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS)
    for dev, ctxargs in (('desktop 1366x820', {'viewport':{'width':1366,'height':820}}), ('iPhone 13 Pro Max', p.devices['iPhone 13 Pro Max'])):
        for label, path in CLIPS:
            res = []
            for i in range(RUNS):
                c = b.new_context(**ctxargs); pg = c.new_page(); errs=[]
                pg.on('pageerror', lambda e: errs.append(str(e)))
                if THROTTLE > 1: c.new_cdp_session(pg).send('Emulation.setCPUThrottlingRate', {'rate': THROTTLE})
                pg.goto(URL); pg.wait_for_timeout(600)
                pg.set_input_files('#file', path)
                try:
                    pg.wait_for_function('__cgs.perf.preview !== undefined', timeout=90000, polling=20)
                    pg.wait_for_function('__cgs.perf.thumbs !== undefined', timeout=90000, polling=50)
                    r = pg.evaluate('({...__cgs.perf})')
                except Exception as e:
                    r = {'error': str(e)[:80], **pg.evaluate('({...__cgs.perf})')}
                r['errs'] = errs; res.append(r); c.close()
            print(dev + (f' (CPU {THROTTLE:g}x slower)' if THROTTLE>1 else ''), '|', label, '|', ' ; '.join(f"preview {r.get('preview')} ms, thumbs {r.get('thumbs')} ms" + (' ERR '+str(r.get('error') or r['errs']) if r.get('error') or r['errs'] else '') for r in res), flush=True)
    b.close()
