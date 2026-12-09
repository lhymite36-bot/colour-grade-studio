import json, os, sys
from playwright.sync_api import sync_playwright
URL = 'file:///workspace/colour-grade-site/index.html'
PHOTO = '/workspace/photo-grade/src/rickshaw_mirror.jpg'
CUBE = '/workspace/colour-grade-site/luts/Cinematic_MoodyFilm.cube'
ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']
os.makedirs('tests/shots', exist_ok=True); os.makedirs('tests/out', exist_ok=True)
import base64, io
from PIL import Image, ImageChops
def near(a, b):
    # custom LUTs are stored with 16-bit precision (same as the built-in LUTs): allow +-1 level on a tiny share of pixels
    im = lambda d: Image.open(io.BytesIO(base64.b64decode(d.split(',')[1]))).convert('RGB')
    d = ImageChops.difference(im(a), im(b)); mx = max(e[1] for e in d.getextrema())
    n = sum(1 for v in d.get_flattened_data() if max(v) > 0) if hasattr(d, 'get_flattened_data') else sum(1 for v in d.getdata() if max(v) > 0)
    return mx <= 1 and n < d.size[0] * d.size[1] * 0.02
fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name, extra if not cond else '')
    if not cond: fails.append(name)
def setup(b, ctx_args, init=None):
    c = b.new_context(accept_downloads=True, **ctx_args)
    if init: c.add_init_script(init)
    pg = c.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept(DIALOG.get('text', '')) if d.type == 'prompt' else d.accept())
    return c, pg, errs
DIALOG = {}
TABOF = {'Look intensity':'looks','Soft glow':'looks','Amount':'sharpen','Radius':'sharpen','Threshold':'sharpen','Clarity':'sharpen'}
def sl(pg, label, v):
    pg.click(f'#tabs button[data-tab={TABOF.get(label,"adjust")}]')
    pg.locator(f'input[aria-label="{label}"]').fill(str(v))
    pg.click('#tabs button[data-tab=looks]')
def state(pg): return pg.evaluate("JSON.stringify({p:__cgs.S.preset,i:(__cgs.S.ints[__cgs.S.preset]??100),g:__cgs.S.glow,a:__cgs.S.adj,s:__cgs.S.sharp})")
def pix(pg):
    pg.wait_for_timeout(900); return pg.evaluate("document.querySelector('#cGraded').toDataURL('image/png')")
def openphoto(pg):
    pg.set_input_files('#file', PHOTO); pg.wait_for_timeout(2500)
def tab(pg, n): pg.click(f'#tabs button[data-tab={n}]')
def setlook(pg):
    pg.evaluate("__cgs.selectPreset('street')"); sl(pg,'Look intensity',70); sl(pg,'Soft glow',20)
    sl(pg,'Exposure',0.35); sl(pg,'Contrast',15); sl(pg,'Highlights',-20); sl(pg,'Shadows',10); sl(pg,'Temperature',12); sl(pg,'Tint',-5); sl(pg,'Saturation',8); sl(pg,'Vibrance',14)
    sl(pg,'Amount',90); sl(pg,'Radius',1.4); sl(pg,'Threshold',4); sl(pg,'Clarity',30)
def scroll_saved(pg): pg.locator('#saved').scroll_into_view_if_needed()

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS)
    # ---------- desktop: save, reload, persist, re-apply ----------
    c, pg, errs = setup(b, {'viewport': {'width':1366,'height':820}})
    pg.goto(URL); pg.wait_for_timeout(500)
    check('storage is persistent on file://', pg.evaluate('__cgs.store.persistent'))
    check('empty state shown', pg.is_visible('#savedEmpty') and pg.is_disabled('#btnExpSet'))
    openphoto(pg); setlook(pg)
    want = state(pg); gradedA = pix(pg)
    pg.fill('#saveName', 'Street warm'); pg.click('#btnSaveSet'); pg.wait_for_timeout(300)
    check('saved item listed', pg.locator('.sitem b').all_inner_texts() == ['Street warm'], pg.locator('.sitem b').all_inner_texts())
    check('input cleared after save', pg.input_value('#saveName') == '')
    scroll_saved(pg); pg.screenshot(path='tests/shots/saved_desktop.png')
    # second, different setting
    pg.evaluate("__cgs.selectPreset('lush')"); sl(pg,'Exposure',-0.4); sl(pg,'Amount',20)
    pg.fill('#saveName', 'Lush soft'); pg.click('#btnSaveSet'); pg.wait_for_timeout(300)
    check('two items, newest first', pg.locator('.sitem b').all_inner_texts() == ['Lush soft','Street warm'])
    # change to something unsaved; last-used must be restored on reload
    pg.evaluate("__cgs.selectPreset('dusk')"); sl(pg,'Contrast',-33); pg.wait_for_timeout(900)
    lastwant = state(pg)
    pg.reload(); pg.wait_for_timeout(700)
    check('last-used restored after reload', state(pg) == lastwant, state(pg)+' vs '+lastwant)
    check('saved list persists after reload', pg.locator('.sitem b').all_inner_texts() == ['Lush soft','Street warm'])
    check('sliders reflect restored state', pg.input_value('input[aria-label="Contrast"]') == '-33')
    openphoto(pg)
    pg.click('#btnReset'); pg.wait_for_timeout(300)
    s = json.loads(state(pg))
    check('Reset still works (adjust + sharpen defaults)', all(v == 0 for v in s['a'].values()) and s['s'] == {'amount':50,'radius':1.0,'thr':2,'clarity':10}, s)
    pg.locator('.sitem', has_text='Street warm').locator('.sapply').click(); pg.wait_for_timeout(300)
    check('tapping saved setting re-applies every value', state(pg) == want, state(pg)+' vs '+want)
    check('graded image identical to when saved', pix(pg) == gradedA)
    check('look note / card selected', pg.evaluate("document.querySelector('#cards .card.on').dataset.id") == 'street')
    # rename / update / delete
    DIALOG['text'] = 'Street renamed'
    pg.locator('.sitem', has_text='Street warm').locator('[data-act=rename]').click(); pg.wait_for_timeout(200)
    check('rename works', 'Street renamed' in pg.locator('.sitem b').all_inner_texts())
    sl(pg,'Exposure',-1)
    it = pg.locator('.sitem', has_text='Street renamed'); it.locator('[data-act=update]').click()
    check('update needs second tap', it.locator('[data-act=update]').inner_text() == 'Tap again')
    it.locator('[data-act=update]').click(); pg.wait_for_timeout(200)
    check('update overwrites with current settings', json.loads(pg.evaluate("JSON.stringify(__cgs.loadSaved().find(x=>x.name=='Street renamed'))"))['adj']['exposure'] == -1.0)
    # export
    with pg.expect_download() as d: pg.click('#btnExpSet')
    path = 'tests/out/' + d.value.suggested_filename; d.value.save_as(path)
    data = json.load(open(path))
    check('export file has both settings', data['app']=='colour-grade-studio' and [x['name'] for x in data['settings']] == ['Lush soft','Street renamed'], data.get('settings') and [x['name'] for x in data['settings']])
    print('export size bytes', os.path.getsize(path))
    # delete all, then import
    for nm in ['Lush soft','Street renamed']:
        it = pg.locator('.sitem', has_text=nm); it.locator('[data-act=delete]').click(); it.locator('[data-act=delete]').click(); pg.wait_for_timeout(150)
    check('delete (two taps) removes items', pg.locator('.sitem').count() == 0)
    pg.set_input_files('#impSet', path); pg.wait_for_timeout(400)
    check('import restores both', sorted(pg.locator('.sitem b').all_inner_texts()) == ['Lush soft','Street renamed'])
    pg.locator('.sitem', has_text='Street renamed').locator('.sapply').click(); pg.wait_for_timeout(300)
    check('imported setting applies', json.loads(state(pg))['a']['exposure'] == -1.0 and json.loads(state(pg))['p']=='street')
    # bad imports
    open('tests/out/bad.json','w').write('{"hello":1}'); pg.set_input_files('#impSet','tests/out/bad.json'); pg.wait_for_timeout(300)
    check('bad file rejected, list unchanged', pg.locator('.sitem').count() == 2 and 'not a Colour Grade Studio' in pg.inner_text('#toast'))
    open('tests/out/evil.json','w').write(json.dumps({'settings':[{'name':'<img src=x onerror=alert(1)>','preset':'nope','intensity':9999,'adj':{'exposure':99,'contrast':'x'},'sharp':{'amount':-5}}]}))
    pg.set_input_files('#impSet','tests/out/evil.json'); pg.wait_for_timeout(300)
    pg.locator('.sitem', has_text='<img').locator('.sapply').click(); pg.wait_for_timeout(300)
    s = json.loads(state(pg))
    check('imported values are clamped / sanitized', s['p']=='natural' and s['i']==100 and s['a']['exposure']==2 and s['a']['contrast']==0 and s['s']['amount']==0, s)
    check('names are plain text (no HTML injection)', pg.locator('.sitem img').count() == 0)
    # ---------- custom LUT ----------
    pg.set_input_files('#lutFile', CUBE); pg.wait_for_timeout(800)
    sl(pg,'Look intensity',80); gradedL = pix(pg)
    pg.fill('#saveName', 'My LUT look'); pg.click('#btnSaveSet'); pg.wait_for_timeout(500)
    check('custom LUT setting saved with LUT', pg.evaluate("__cgs.loadSaved()[0].lutSig") is not None and pg.evaluate("__cgs.store.keys().filter(k=>k.startsWith('cgs.lut.')).length + __cgs.libLuts.size") >= 1)
    pg.reload(); pg.wait_for_timeout(700); openphoto(pg)
    check('custom LUT restored as last-used after reload', pg.evaluate("document.querySelector('#cards .card.on b').textContent") == 'Cinematic_MoodyFilm', pg.evaluate("document.querySelector('#cards .card.on b')?.textContent"))
    pg.evaluate("__cgs.selectPreset('natural')"); pg.wait_for_timeout(300)
    pg.locator('.sitem', has_text='My LUT look').locator('.sapply').click(); pg.wait_for_timeout(500)
    check('custom LUT look re-applies identically', near(pix(pg), gradedL))
    with pg.expect_download() as d: pg.click('#btnExpSet')
    path2 = 'tests/out/' + 'lut_' + d.value.suggested_filename; d.value.save_as(path2)
    check('export carries custom LUT', any('lut' in x for x in json.load(open(path2))['settings']))
    print('export-with-LUT size KB', os.path.getsize(path2)//1024)
    # wipe storage entirely, import file with LUT, apply
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(600)
    check('after clear: empty list', pg.locator('.sitem').count() == 0)
    pg.set_input_files('#impSet', path2); pg.wait_for_timeout(600); openphoto(pg)
    pg.locator('.sitem', has_text='My LUT look').locator('.sapply').click(); pg.wait_for_timeout(500)
    check('imported LUT setting re-applies identically', near(pix(pg), gradedL))
    check('no page errors (desktop)', not errs, errs)
    c.close()
    # ---------- storage blocked ----------
    blocked = "Object.defineProperty(window,'localStorage',{get(){throw new DOMException('denied','SecurityError')}});"
    c, pg, errs = setup(b, {'viewport': {'width':1366,'height':820}}, blocked)
    pg.goto(URL); pg.wait_for_timeout(500); openphoto(pg)
    check('blocked: store not persistent, warning shown', not pg.evaluate('__cgs.store.persistent') and 'blocking storage' in pg.inner_text('#savedNote'))
    sl(pg,'Exposure',0.5); pg.fill('#saveName','Temp'); pg.click('#btnSaveSet'); pg.wait_for_timeout(300)
    check('blocked: still saves for this session', pg.locator('.sitem b').all_inner_texts() == ['Temp'])
    sl(pg,'Exposure',-0.5); pg.locator('.sitem .sapply').click(); pg.wait_for_timeout(200)
    check('blocked: applies', json.loads(state(pg))['a']['exposure'] == 0.5)
    with pg.expect_download() as d: pg.click('#btnExpSet')
    check('blocked: export still works', d.value.suggested_filename.endswith('.json'))
    check('no page errors (blocked)', not errs, errs)
    c.close()
    # ---------- iPhone ----------
    c, pg, errs = setup(b, p.devices['iPhone 13 Pro Max'] if 'iPhone 13 Pro Max' in p.devices else p.devices['iPhone 13'])
    pg.goto(URL); pg.wait_for_timeout(500); openphoto(pg)
    setlook(pg); pg.fill('#saveName','Street warm'); pg.click('#btnSaveSet'); pg.wait_for_timeout(300)
    pg.evaluate("__cgs.selectPreset('lush')"); sl(pg,'Exposure',-0.4)
    pg.fill('#saveName','Lush soft'); pg.click('#btnSaveSet'); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('#toast').hidden=true")
    scroll_saved(pg); pg.wait_for_timeout(300); pg.screenshot(path='tests/shots/saved_mobile.png')
    pg.evaluate("window.scrollTo(0,0)"); pg.screenshot(path='tests/shots/saved_mobile_top.png')
    check('mobile: no horizontal overflow', pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), pg.evaluate("[document.documentElement.scrollWidth, innerWidth]"))
    pg.locator('.sitem', has_text='Street warm').locator('.sapply').click(); pg.wait_for_timeout(300)
    check('mobile: apply works', json.loads(state(pg))['p'] == 'street')
    pg.reload(); pg.wait_for_timeout(600)
    check('mobile: persists after reload', pg.locator('.sitem').count() == 2)
    # no media yet: locked panel but saved section usable
    pg.locator('.sitem', has_text='Lush soft').locator('.sapply').click(); pg.wait_for_timeout(200)
    check('mobile: apply works before opening a photo', json.loads(state(pg))['p'] == 'lush' and 'Open a photo' in pg.inner_text('#toast'))
    check('no page errors (mobile)', not errs, errs)
    c.close(); b.close()
print('\nFAILED:', fails if fails else 'none')
sys.exit(1 if fails else 0)

