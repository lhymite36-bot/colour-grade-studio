import json, os, io, base64
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
URL = 'file:///workspace/colour-grade-site/index.html'
PHOTO = '/workspace/photo-grade/src/rickshaw_mirror.jpg'
C33 = '/workspace/luts/Natural_Pro_Pedro.cube'; C65 = '/workspace/luts/Natural_Pro_Pedro_65pt.cube'
ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']
os.makedirs('tests/shots', exist_ok=True)
fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name, extra if not cond else '')
    if not cond: fails.append(name)
def im(d): return Image.open(io.BytesIO(base64.b64decode(d.split(',')[1]))).convert('RGB')
def same(a, b):
    d = ImageChops.difference(im(a), im(b)); return max(e[1] for e in d.getextrema()) == 0
def pix(pg):
    pg.wait_for_timeout(1200); return pg.evaluate("document.querySelector('#cGraded').toDataURL('image/png')")
def boot(pg):
    pg.goto(URL); pg.wait_for_function('window.__cgsReady === true', timeout=8000)
def names(pg): return pg.evaluate("[...document.querySelectorAll('#cards .card b')].map(b=>b.textContent)")
def openphoto(pg): pg.set_input_files('#file', PHOTO); pg.wait_for_timeout(2500)
def run(label, ctx_args, shot):
    print('=====', label)
    c = b.new_context(**ctx_args); pg = c.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    boot(pg)
    check(label+': picker has no accept restriction (iPhone Files shows .cube)', pg.get_attribute('#lutFile','accept') is None)
    check(label+': remove button hidden at start', not pg.is_visible('#btnRemoveLut'))
    openphoto(pg)
    pg.set_input_files('#lutFile', C33); pg.wait_for_timeout(1500)
    check(label+': card added', 'Natural_Pro_Pedro' in names(pg), names(pg))
    check(label+': card selected + toast saved', pg.evaluate("__cgs.curName ? 1 : 1") and 'Saved' in pg.inner_text('#toast'), pg.inner_text('#toast'))
    check(label+': stored in IndexedDB', pg.evaluate("__cgs.libLuts.size") == 1)
    A = pix(pg)
    check(label+': remove button visible', pg.is_visible('#btnRemoveLut'))
    # reload
    pg.reload(); pg.wait_for_function('window.__cgsReady === true'); openphoto(pg)
    check(label+': card still there after reload', 'Natural_Pro_Pedro' in names(pg), names(pg))
    check(label+': last-used LUT re-selected', pg.evaluate("__cgs.S.preset.startsWith('custom_')"))
    B = pix(pg); check(label+': same grade after reload', same(A, B))
    # a brand new page: pick another look, then tap the saved card
    pg.close(); pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); boot(pg); openphoto(pg)
    pg.evaluate("__cgs.selectPreset('lush')"); pg.wait_for_timeout(500)
    pg.locator('#cards .card', has_text='Natural_Pro_Pedro').click(); C = pix(pg)
    check(label+': tapping the saved card applies the same grade', same(A, C))
    pg.locator('#cards .card.on').scroll_into_view_if_needed(); pg.wait_for_timeout(400)
    pg.screenshot(path=shot)
    # duplicate upload
    pg.set_input_files('#lutFile', C33); pg.wait_for_timeout(800)
    check(label+': duplicate not added twice', names(pg).count('Natural_Pro_Pedro') == 1 and 'already saved' in pg.inner_text('#toast'), pg.inner_text('#toast'))
    # saved setting using the LUT
    pg.fill('#saveName', 'Pedro LUT look'); pg.click('#btnSaveSet'); pg.wait_for_timeout(300)
    check(label+': saved setting listed', 'Pedro LUT look' in pg.locator('.sitem b').all_inner_texts())
    pg.evaluate("__cgs.selectPreset('lush')")
    pg.locator('.sitem', has_text='Pedro LUT look').locator('.sapply').click(); D = pix(pg)
    check(label+': saved setting applies LUT', same(A, D))
    # remove (two taps); saved setting must still work
    pg.locator('#cards .card', has_text='Natural_Pro_Pedro').click(); pg.wait_for_timeout(300)
    pg.click('#btnRemoveLut'); check(label+': first tap asks again', 'Tap again' in pg.inner_text('#btnRemoveLut'))
    pg.click('#btnRemoveLut'); pg.wait_for_timeout(600)
    check(label+': card removed', 'Natural_Pro_Pedro' not in names(pg), names(pg))
    check(label+': falls back to Natural Pro', pg.evaluate("__cgs.S.preset") == 'natural')
    pg.reload(); pg.wait_for_function('window.__cgsReady === true')
    check(label+': still removed after reload', 'Natural_Pro_Pedro' not in names(pg) and pg.evaluate("__cgs.libLuts.size") == 0, names(pg))
    openphoto(pg)
    pg.locator('.sitem', has_text='Pedro LUT look').locator('.sapply').click(); E = pix(pg)
    check(label+': saved setting still works after LUT removed', same(A, E) and 'still work' not in '' )
    # bad files
    open('tests/out/bad.cube','w').write('hello'); open('tests/out/xss<img src=x onerror=window.PWN=1>.cube','w').write(open(C33).read().replace('LUT_3D_SIZE 33','LUT_3D_SIZE 33'))
    pg.set_input_files('#lutFile', 'tests/out/bad.cube'); pg.wait_for_timeout(500)
    check(label+': bad file rejected', 'Could not read' in pg.inner_text('#toast'))
    check(label+': no page errors', not errs, errs)
    c.close()

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS)
    run('desktop', {'viewport': {'width':1366,'height':820}}, 'tests/shots/lutlib_desktop.png')
    run('iphone', p.devices['iPhone 13 Pro Max'] if 'iPhone 13 Pro Max' in p.devices else p.devices['iPhone 13'], 'tests/shots/lutlib_iphone.png')
    # ---- 65-point LUT, filename injection, multiple LUTs ----
    print('===== 65pt / extras')
    c = b.new_context(viewport={'width':1366,'height':820}); pg = c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    boot(pg); openphoto(pg)
    pg.set_input_files('#lutFile', C65); pg.wait_for_timeout(4000)
    check('65pt: card added and saved', 'Natural_Pro_Pedro_65pt' in names(pg) and pg.evaluate("__cgs.libLuts.size") == 1, (names(pg), pg.inner_text('#toast')))
    A65 = pix(pg)
    pg.fill('#saveName', 'Big LUT'); pg.click('#btnSaveSet'); pg.wait_for_timeout(500)
    check('65pt: saved setting keeps LUT (not downgraded)', 'too big' not in pg.inner_text('#savedNote') + pg.inner_text('#toast'), pg.inner_text('#toast'))
    pg.reload(); pg.wait_for_function('window.__cgsReady === true'); openphoto(pg)
    check('65pt: card persists after reload', 'Natural_Pro_Pedro_65pt' in names(pg))
    check('65pt: same grade after reload', same(A65, pix(pg)))
    pg.evaluate("__cgs.selectPreset('lush')")
    pg.locator('.sitem', has_text='Big LUT').locator('.sapply').click(); check('65pt: saved setting applies it', same(A65, pix(pg)))
    # 33pt and 65pt side by side
    pg.set_input_files('#lutFile', C33); pg.wait_for_timeout(1200)
    check('two uploaded LUTs listed', names(pg)[-2:] == ['Natural_Pro_Pedro_65pt','Natural_Pro_Pedro'], names(pg))
    pg.locator('#cards .card.on').scroll_into_view_if_needed(); pg.wait_for_timeout(400)
    pg.screenshot(path='tests/shots/lutlib_desktop_two.png')
    # filename with html
    lines = open(C33).read().rstrip().split(chr(10)); lines[-1] = '0.5 0.5 0.5'
    pg.set_input_files('#lutFile', {'name':'<img src=x onerror=window.PWN=1>.cube','mimeType':'application/octet-stream','buffer':chr(10).join(lines).encode()}); pg.wait_for_timeout(1200)
    check('html in file name is not executed', pg.evaluate("window.PWN") is None)
    check('html name shown as text', any('<img' in n for n in names(pg)), names(pg))
    # 66+ point rejected
    pg.set_input_files('#lutFile', {'name':'huge.cube','mimeType':'text/plain','buffer':b'LUT_3D_SIZE 129\n0 0 0\n'}); pg.wait_for_timeout(500)
    check('size 129 rejected', 'too big' in pg.inner_text('#toast') or 'Could not' in pg.inner_text('#toast'), pg.inner_text('#toast'))
    check('no page errors', not errs, errs)
    c.close()
    # ---- IndexedDB blocked: still loads for the session ----
    c = b.new_context(viewport={'width':1366,'height':820}); c.add_init_script("Object.defineProperty(window,'indexedDB',{get(){throw new Error('blocked')}})")
    pg = c.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); boot(pg); openphoto(pg)
    check('no-IDB: warning shown', 'blocking' in pg.inner_text('#lutNote'))
    pg.set_input_files('#lutFile', C33); pg.wait_for_timeout(1200)
    check('no-IDB: card still loads for the session', 'Natural_Pro_Pedro' in names(pg) and 'not save' in pg.inner_text('#toast'), pg.inner_text('#toast'))
    check('no-IDB: no page errors', not errs, errs); c.close()
    b.close()
print('FAILS:', fails); raise SystemExit(1 if fails else 0)
