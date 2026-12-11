/* ---------- Colour Grade Studio: app ---------- */
(function(){
'use strict';
const $ = (s) => document.querySelector(s);
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_TOUCH = matchMedia('(pointer:coarse)').matches;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const tick = () => new Promise((r) => setTimeout(r, 0));
function toast(msg, ms = 3800){ const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms); }

/* ================= WebGL pipeline ================= */
const glc = document.createElement('canvas');
const gl = glc.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
if (!gl) { document.body.innerHTML = '<p style="padding:30px;font:16px system-ui;color:#fff">This browser does not support WebGL2, which Colour Grade Studio needs. Please use a recent Safari (iOS 15+), Chrome, Edge or Firefox.</p>'; throw new Error('no webgl2'); }
const HAS_FLOAT = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
const FMT = HAS_FLOAT ? { i: gl.RGBA16F, t: gl.HALF_FLOAT } : { i: gl.RGBA8, t: gl.UNSIGNED_BYTE };
const MAX_TEX = gl.getParameter(gl.MAX_TEXTURE_SIZE);

function compile(type, src){ const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n')); return s; }
function program(fs){ const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); p.u = {}; return p; }
const P = { copy: program(FS_COPY), blur: program(FS_BLUR), grade: program(FS_GRADE), fin: program(FS_FINAL) };
const INTS = new Set(['uMode', 'uNSec', 'uUseB1', 'uUseB2', 'uT', 'uSrc', 'uLut', 'uG', 'uB1', 'uB2']);
function setU(p, obj){
  gl.useProgram(p);
  for (const k in obj) {
    let l = p.u[k]; if (l === undefined) { l = p.u[k] = gl.getUniformLocation(p, k); if (l === null && !k.endsWith('[0]')) { p.u[k] = gl.getUniformLocation(p, k + '[0]'); l = p.u[k]; } }
    if (l === null) continue;
    const v = obj[k];
    if (typeof v === 'number') { INTS.has(k) ? gl.uniform1i(l, v) : gl.uniform1f(l, v); }
    else if (k === 'uSecE') gl.uniform3fv(l, v); else if (v.length === 2) gl.uniform2fv(l, v); else if (v.length === 3) gl.uniform3fv(l, v); else gl.uniform4fv(l, v);
  }
}
const vao = gl.createVertexArray(); gl.bindVertexArray(vao);

function newTex2D(w, h, internal, type, filter){
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (w) gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
  return t;
}
const pool = new Map();
function target(key, w, h){
  let t = pool.get(key);
  if (t && t.w === w && t.h === h) return t;
  if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
  const tex = newTex2D(w, h, FMT.i, FMT.t);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  t = { tex, fbo, w, h }; pool.set(key, t); return t;
}
function drawTo(t, w, h){ gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
function bindTex(unit, tex, kind){ gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind || gl.TEXTURE_2D, tex); }

const srcTex = newTex2D(0, 0, 0, 0);
const dummy3D = (() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return t; })();
const lutCache = new Map();
function lutTexture(id, lut){
  if (lutCache.has(id)) return lutCache.get(id);
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, lut.size, lut.size, lut.size, 0, gl.RGBA, gl.FLOAT, lut.data);
  const rec = { tex: t, size: lut.size }; lutCache.set(id, rec); return rec;
}
const LUTS = {};
for (const k in EMBEDDED_LUTS) LUTS[k] = decodeEmbeddedLut(EMBEDDED_LUTS[k].b64, EMBEDDED_LUTS[k].size);

function uploadSrc(src, mip){
  bindTex(0, srcTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
  if (mip) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
  else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
}
function blur(srcT, sigma, kT, kB){
  const t = target(kT, srcT.w, srcT.h), b = target(kB, srcT.w, srcT.h);
  gl.useProgram(P.blur);
  bindTex(0, srcT.tex); setU(P.blur, { uT: 0, uStep: [1 / srcT.w, 0], uSigma: sigma }); drawTo(t, t.w, t.h);
  bindTex(0, t.tex); setU(P.blur, { uStep: [0, 1 / srcT.h] }); drawTo(b, b.w, b.h);
  return b;
}
function down(srcT, key){
  const t = target(key, Math.max(1, Math.ceil(srcT.w / 2)), Math.max(1, Math.ceil(srcT.h / 2)));
  bindTex(0, srcT.tex); setU(P.copy, { uT: 0 }); drawTo(t, t.w, t.h); return t;
}

/* Build grade uniforms from preset + intensity + manual adjustments */
function gradeUniforms(o){
  const pr = o.preset, a = o.adj, p = pr.p || IDENT;
  const u = {
    uMode: pr.mode, uInt: pr.mode === 0 ? 0 : o.intensity,
    uExp: a.exposure, uTemp: a.temp / 100, uTint: a.tint / 100, uCon: a.contrast / 100, uHi: a.highlights / 100, uSh: a.shadows / 100, uSat: a.saturation / 100, uVib: a.vibrance / 100,
    uPTT: p.ptt, uLGG: p.lgg, uBC: p.bc, uLook: p.look, uChroma: p.chroma, uLvs: p.lvs, uSplit: p.split, uTeal: p.teal, uProt: p.prot, uNSec: p.sec.length, uHT: p.ht,
  };
  const H = new Float32Array(16), L = new Float32Array(16), E = new Float32Array(12);
  p.sec.slice(0, 4).forEach((s, i) => { H.set(s.slice(0, 4), i * 4); L.set([s[4], s[5], s[6], 1], i * 4); E.set(s.slice(7, 10), i * 3); });
  u.uSecH = H; u.uSecL = L; u.uSecE = E;
  return u;
}
/* Core: src (canvas/video/img) -> glc sized outW x outH. o: {preset,intensity,adj,sharp,glow,scale,refLong,srcW,srcH} */
function render(src, srcW, srcH, outW, outH, o){
  if (glc.width !== outW || glc.height !== outH) { glc.width = outW; glc.height = outH; }
  uploadSrc(src, srcW > outW * 1.6);
  gl.disable(gl.BLEND);
  const G = target('G', outW, outH);
  gl.useProgram(P.grade);
  bindTex(0, srcTex);
  const pr = o.preset; let lutRec = null;
  if (pr.mode === 1) { const lut = pr.customLut || LUTS[pr.lut]; lutRec = lutTexture(pr.customLut ? pr.id : pr.lut, lut); }
  bindTex(1, lutRec ? lutRec.tex : dummy3D, gl.TEXTURE_3D);
  const gu = gradeUniforms(o); gu.uSrc = 0; gu.uLut = 1;
  if (lutRec) gu.uLutP = [(lutRec.size - 1) / lutRec.size, 0.5 / lutRec.size]; else gu.uLutP = [1, 0];
  setU(P.grade, gu); drawTo(G, outW, outH);

  const sh = o.sharp; let B1 = null, B2 = null;
  if (sh.amount > 0) B1 = blur(G, Math.max(0.2, sh.radius * o.scale), 'T1', 'B1');
  const pp = pr.p || IDENT, soft = pr.mode === 0 ? 0 : (pp.soft || 0) * o.intensity, grain = pr.mode === 0 ? 0 : (pp.grain || 0) * o.intensity;
  if (sh.clarity > 0 || o.glow > 0 || soft !== 0) {
    const sigma = 0.012 * o.refLong; let cur = G, ds = 1, lvl = 0;
    while (sigma / ds > 4) { cur = down(cur, 'D' + lvl); ds *= 2; lvl++; }
    B2 = blur(cur, Math.max(0.5, sigma / ds), 'T2', 'B2');
  }
  gl.useProgram(P.fin);
  bindTex(0, G.tex); bindTex(1, (B1 || G).tex); bindTex(2, (B2 || G).tex);
  setU(P.fin, { uG: 0, uB1: 1, uB2: 2, uAmt: sh.amount / 100, uThr: sh.thr / 255, uClar: sh.clarity / 100 * 1.2 + soft, uGrain: grain, uGrainSz: Math.max(1, o.refLong / 1100), uGO: [o.ox || 0, o.oy || 0, outH], uGlow: o.glow / 100, uGlowThr: 0.5, uUseB1: B1 ? 1 : 0, uUseB2: B2 ? 1 : 0 });
  drawTo(null, outW, outH);
}

/* ================= State ================= */
const ADJ0 = { exposure: 0, contrast: 0, highlights: 0, shadows: 0, temp: 0, tint: 0, saturation: 0, vibrance: 0 };
const SHARP0 = { amount: 50, radius: 1.0, thr: 2, clarity: 10 };
const S = { preset: 'natural', ints: {}, adj: { ...ADJ0 }, sharp: { ...SHARP0 }, glow: 0, split: 0.5, zoom: false, zx: 0, zy: 0, holding: false };
const presets = PRESETS.slice();
let M = null; // current media
const cOrig = $('#cOrig'), cGraded = $('#cGraded'), frame = $('#frame'), stage = $('#stage'), vid = $('#vid');
function curPreset(){ return presets.find((p) => p.id === S.preset); }
function curInt(){ return (S.ints[S.preset] ?? 100) / 100; }
function opts(scale, refLong){ return { preset: curPreset(), intensity: curInt(), adj: S.adj, sharp: S.sharp, glow: S.glow, scale, refLong }; }

/* ================= UI: sliders ================= */
const sliderApi = {};
function addSlider(box, id, label, min, max, step, val, fmt, onInput){
  const d = document.createElement('div'); d.className = 'sl';
  d.innerHTML = `<div class="row"><b>${label}</b><span></span></div><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" aria-label="${label}">`;
  const inp = d.querySelector('input'), sp = d.querySelector('span');
  const upd = () => { sp.textContent = fmt(+inp.value); inp.style.setProperty('--p', ((inp.value - min) / (max - min) * 100) + '%'); };
  inp.addEventListener('input', () => { upd(); onInput(+inp.value); });
  const reset = () => { inp.value = val; upd(); onInput(val); };
  d.querySelector('.row').addEventListener('dblclick', reset);
  let lt = 0; d.querySelector('.row').addEventListener('touchend', () => { const n = Date.now(); if (n - lt < 320) reset(); lt = n; });
  upd(); box.appendChild(d);
  sliderApi[id] = { set(v){ inp.value = v; upd(); }, def: val, min, max };
  return d;
}
const sg = (v) => (v > 0 ? '+' : '') + v;
function buildSliders(){
  const L = $('#sl-looks'), A = $('#sl-adjust'), K = $('#sl-sharpen');
  addSlider(L, 'intensity', 'Look intensity', 0, 100, 1, 100, (v) => v + '%', (v) => { S.ints[S.preset] = v; schedule(); });
  addSlider(L, 'glow', 'Soft glow', 0, 60, 1, 0, (v) => v + '', (v) => { S.glow = v; schedule(); });
  const adj = (k, label, min, max, step, fmt) => addSlider(A, k, label, min, max, step, 0, fmt || ((v) => sg(v)), (v) => { S.adj[k] = v; schedule(); });
  adj('exposure', 'Exposure', -2, 2, 0.01, (v) => sg(v.toFixed(2)) + ' EV');
  adj('contrast', 'Contrast', -100, 100, 1); adj('highlights', 'Highlights', -100, 100, 1); adj('shadows', 'Shadows', -100, 100, 1);
  adj('temp', 'Temperature', -100, 100, 1); adj('tint', 'Tint', -100, 100, 1); adj('saturation', 'Saturation', -100, 100, 1); adj('vibrance', 'Vibrance', -100, 100, 1);
  const sh = (k, label, min, max, step, fmt) => addSlider(K, k, label, min, max, step, SHARP0[k], fmt, (v) => { S.sharp[k] = v; schedule(); });
  sh('amount', 'Amount', 0, 150, 1, (v) => v + '%'); sh('radius', 'Radius', 0.3, 3, 0.1, (v) => v.toFixed(1) + ' px');
  sh('thr', 'Threshold', 0, 20, 1, (v) => v + ''); sh('clarity', 'Clarity', 0, 100, 1, (v) => v + '');
}
buildSliders();

/* ================= Look cards ================= */
const cardsBox = $('#cards'); const cardEls = {};
function buildCards(){
  cardsBox.innerHTML = '';
  for (const p of presets) {
    const b = document.createElement('button'); b.className = 'card'; b.dataset.id = p.id;
    b.innerHTML = `<span class="th"><span class="sw" style="background:linear-gradient(135deg,${p.swatch[0]},${p.swatch[1]})"></span><canvas width="1" height="1" hidden></canvas></span><b></b>`;
    b.querySelector('b').textContent = p.name; if (p.customLut) b.classList.add('mine');
    b.addEventListener('click', () => selectPreset(p.id));
    cardsBox.appendChild(b); cardEls[p.id] = b;
  }
  markCards();
}
function markCards(){ for (const id in cardEls) cardEls[id].classList.toggle('on', id === S.preset); }
function selectPreset(id){
  S.preset = id; const p = curPreset(); S.glow = p.glow || 0; sliderApi.glow.set(S.glow);
  sliderApi.intensity.set(S.ints[id] ?? 100);
  document.querySelector('#sl-looks .sl').style.display = p.mode === 0 ? 'none' : '';
  $('#btnRemoveLut').hidden = !p.customLut; resetRemoveBtn();
  $('#lookNote').textContent = p.note ? p.name + ' — ' + p.note + (p.mode === 1 ? '. Applied as a 3D LUT on the GPU.' : '.') : '';
  markCards(); schedule();
  const el = cardEls[id]; if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (e) {} }
}
buildCards(); selectPreset('natural');

/* ================= Tabs, misc UI ================= */
for (const b of document.querySelectorAll('#tabs button')) b.addEventListener('click', () => {
  document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tp').forEach((x) => x.classList.toggle('on', x.id === 'tp-' + b.dataset.tab));
  if (b.dataset.tab === 'looks' && thumbsDirty) renderThumbs();
});
function showTab(name){ document.querySelector(`#tabs button[data-tab=${name}]`).click(); }
$('#resetAdjust').addEventListener('click', () => { Object.assign(S.adj, ADJ0); for (const k in ADJ0) sliderApi[k].set(0); schedule(); });
$('#resetSharpen').addEventListener('click', () => { Object.assign(S.sharp, SHARP0); for (const k in SHARP0) sliderApi[k].set(SHARP0[k]); schedule(); });
$('#btnReset').addEventListener('click', () => { $('#resetAdjust').click(); $('#resetSharpen').click(); S.ints = {}; selectPreset(S.preset); });
$('#lutFile').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    if (f.size > 20 * 1024 * 1024) throw new Error('that file is too big for a LUT');
    const lut = parseCube(await f.text()); const name = (f.name.replace(/\.cube$/i, '').trim() || 'My LUT').slice(0, 60);
    const b64 = encodeLut(lut), sig = hashStr(b64) + lut.size;
    const had = presets.find((p) => p.customLut && p._lut && p._lut.sig === sig);
    if (had) { selectPreset(had.id); toast(libLuts.has(sig) ? 'That LUT is already saved. Tap its card any time to use it.' : 'That LUT is already loaded.'); return; }
    const rec = { sig, name, size: lut.size, b64, added: Date.now() };
    const id = customPresetFor(rec); selectPreset(id);
    const ok = await saveToLibrary(rec); const pr = presets.find((p) => p.id === id);
    if (pr) { pr.note = ok ? 'Your saved LUT' : 'Your LUT (not saved)'; if (S.preset === id) selectPreset(id); }
    toast(ok ? 'Saved “' + name + '” on this device. It will stay in your looks.' : 'Loaded “' + name + '”, but this browser could not save it (storage is blocked or full), so it only lasts until you close the page.', ok ? 3800 : 6500);
  } catch (err) { toast('Could not read that LUT: ' + err.message, 5000); }
});

/* ================= Media loading ================= */
function downscaleCanvas(src, sw, sh, tw, th){
  let c = src, cw = sw, ch = sh;
  while (cw / 2 >= tw * 1.0 && ch / 2 >= th * 1.0) {
    const n = document.createElement('canvas'); n.width = Math.max(tw, Math.round(cw / 2)); n.height = Math.max(th, Math.round(ch / 2));
    const x = n.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, n.width, n.height); c = n; cw = n.width; ch = n.height;
  }
  const out = document.createElement('canvas'); out.width = tw; out.height = th;
  const x = out.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, tw, th); return out;
}
function setBusy(b, txt){ $('#busy').hidden = !b; $('#busyTxt').textContent = b && txt ? txt : ''; }
function resetResult(){ $('#result').hidden = true; $('#prog').hidden = true; $('#exNote').textContent = ''; if (M && M.lastUrl) { URL.revokeObjectURL(M.lastUrl); M.lastUrl = null; } }
const perf = {};
async function openFile(file){
  if (!file) return;
  for (const k in perf) delete perf[k]; perf.start = performance.now();
  resetResult(); S.zoom = false; $('#btnZoom').classList.remove('on');
  const isVid = file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(file.name);
  try { isVid ? await openVideo(file) : await openImage(file); }
  catch (err) { console.error(err); setBusy(false); frame.hidden = !M; $('#empty').hidden = !!M; toast(err.message || 'Could not open that file', 8000); }
}
async function openImage(file){
  frame.hidden = false; $('#empty').hidden = true; setBusy(true);
  teardownVideo();
  const url = URL.createObjectURL(file);
  const img = new Image(); img.decoding = 'async'; img.src = url;
  try { await img.decode(); }
  catch (e) { URL.revokeObjectURL(url); frame.hidden = !M; $('#empty').hidden = !!M; throw new Error(/hei[cf]/i.test(file.name + file.type) ? 'This browser can’t open HEIC. On iPhone, Safari converts it to JPEG when you pick it from Photos. On PC, export as JPEG first.' : 'Could not decode that image. Try a JPEG or PNG.'); }
  const w = img.naturalWidth, h = img.naturalHeight;
  const cap = IS_TOUCH ? 1600 : 2000, s = Math.min(1, cap / Math.max(w, h));
  const pw = Math.max(1, Math.round(w * s)), ph = Math.max(1, Math.round(h * s));
  const prev = downscaleCanvas(img, w, h, pw, ph);
  const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
  M = { type: 'image', name: base, w, h, img, prev, pw, ph, url };
  cOrig.width = cGraded.width = pw; cOrig.height = cGraded.height = ph;
  cOrig.getContext('2d').drawImage(prev, 0, 0);
  $('#exPhoto').hidden = false; $('#exVideo').hidden = true; vid.hidden = true; cOrig.hidden = false;
  $('#vbar').hidden = true; stage.classList.remove('hasv'); $('#btnSound').hidden = true;
  const mp = (w * h / 1e6).toFixed(1);
  $('#exInfo').textContent = `${w} × ${h} (${mp} MP) · JPEG quality 95`;
  afterOpen(); queueThumbs();
}
function afterOpen(){
  $('#panel').classList.remove('locked'); $('#btnZoom').hidden = !(M && M.type === 'image');
  setBusy(false); $('#stageTools').hidden = false; $('#btnReset').hidden = false; fit(); S.split = 0.5; setSplit(0.5); if (M && M.type === 'video') { try { drawVideoPreview(); } catch (e) {} } schedule();
}
/* Preview long edge: no more pixels than the screen can show (the export always uses the full-size clip) */
function previewDims(w, h){
  const cs = getComputedStyle(stage);
  const aw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), ah = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const full = IS_TOUCH ? 1080 : 1440; let cap = full;
  if (aw > 40 && ah > 40) { const ar = w / h; const fw = Math.min(aw, ah * ar), fh = fw / ar; cap = Math.min(full, Math.max(480, Math.ceil(Math.max(fw, fh) * Math.min(devicePixelRatio || 1, IS_TOUCH ? 3 : 2)))); }
  const s = Math.min(1, cap / Math.max(w, h)); return [Math.max(2, Math.round(w * s)), Math.max(2, Math.round(h * s)), full];
}
function fit(){
  if (!M) return;
  const cs = getComputedStyle(stage);
  const aw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const ah = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const ar = M.dw ? M.dw / M.dh : M.w / M.h;
  let w = Math.min(aw, ah * ar), h = w / ar; w = Math.max(40, w); h = Math.max(40, h);
  frame.style.width = Math.round(w) + 'px'; frame.style.height = Math.round(h) + 'px';
  if (M.type === 'video' && !exporting) { const [pw, ph, full] = previewDims(M.w, M.h); if (pw > M.pw * 1.1 && M.pw < Math.min(M.w, full)) { M.pw = pw; M.ph = ph; cGraded.width = pw; cGraded.height = ph; } }
  if (S.zoom || M.type === 'video') schedule();
}
addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250));
$('#file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; openFile(f); });
for (const ev of ['dragenter', 'dragover']) stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.add('dragover'); });
for (const ev of ['dragleave', 'drop']) stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.remove('dragover'); });
stage.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) openFile(f); });
addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])][0]; if (f) openFile(f); });

/* ================= Before/after + zoom ================= */
function setSplit(p){ S.split = Math.min(1, Math.max(0, p)); const v = S.holding ? 1 : S.split; cGraded.style.clipPath = `inset(0 0 0 ${v * 100}%)`; $('#divider').style.left = (v * 100) + '%'; $('#divider').style.opacity = S.holding ? 0 : 1; }
let drag = null;
frame.addEventListener('pointerdown', (e) => {
  if (!M) return; const r = frame.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width;
  const nearDivider = Math.abs(px - S.split) * r.width < 34;
  drag = { mode: S.zoom && !nearDivider ? 'pan' : 'split', x: e.clientX, y: e.clientY, zx: S.zx, zy: S.zy };
  frame.setPointerCapture(e.pointerId); if (drag.mode === 'split') setSplit(px);
});
frame.addEventListener('pointermove', (e) => {
  if (!drag) return; const r = frame.getBoundingClientRect();
  if (drag.mode === 'split') setSplit((e.clientX - r.left) / r.width);
  else { const k = (cGraded.width / r.width); S.zx = drag.zx - (e.clientX - drag.x) * k; S.zy = drag.zy - (e.clientY - drag.y) * k; schedule(); }
});
const endDrag = () => { drag = null; }; frame.addEventListener('pointerup', endDrag); frame.addEventListener('pointercancel', endDrag);
const hold = (on) => () => { S.holding = on; setSplit(S.split); };
const bh = $('#btnHold');
bh.addEventListener('pointerdown', (e) => { e.preventDefault(); hold(true)(); }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) bh.addEventListener(ev, hold(false));
bh.addEventListener('contextmenu', (e) => e.preventDefault());
$('#btnZoom').addEventListener('click', () => {
  if (!M || M.type !== 'image') { toast('1:1 view is for photos'); return; }
  S.zoom = !S.zoom; $('#btnZoom').classList.toggle('on', S.zoom);
  if (S.zoom) { const dpr = Math.min(devicePixelRatio || 1, 3); S.zx = M.w / 2 - frame.clientWidth * dpr / 2; S.zy = M.h / 2 - frame.clientHeight * dpr / 2; toast('100% view: drag to pan, then compare with the divider', 2600); }
  else { cOrig.width = cGraded.width = M.pw; cOrig.height = cGraded.height = M.ph; cOrig.getContext('2d').drawImage(M.prev, 0, 0); }
  schedule();
});

/* ================= Rendering ================= */
var raf = 0;
function schedule(){ persistLastSoon(); if (!raf) raf = requestAnimationFrame(() => { raf = 0; try { doRender(); } catch (e) { console.error(e); } }); }
function marginFor(refLong, sh, glow, scale, soft){
  const sig = 0.012 * refLong; let m = 3 * Math.max(0.2, sh.radius * scale) + 6;
  if (sh.clarity > 0 || glow > 0 || soft) m = Math.max(m, 3 * sig + 8);
  return Math.max(64, Math.ceil(m / 64) * 64);
}
const tileSrc = document.createElement('canvas');
/* Render region (x,y,w,h in output px, full image = fullW x fullH output px) of an HTMLImageElement; draws to ctx at (dx,dy). */
function renderRegion(img, imgW, imgH, fullW, fullH, x, y, w, h, scale, ctx, dx, dy, o){
  const m = marginFor(Math.max(fullW, fullH), o.sharp, o.glow, scale, o.preset.mode !== 0 && o.preset.p && o.preset.p.soft);
  const x0 = Math.max(0, Math.floor((x - m) / 64) * 64), y0 = Math.max(0, Math.floor((y - m) / 64) * 64);
  let x1 = Math.min(fullW, Math.ceil((x + w + m) / 64) * 64), y1 = Math.min(fullH, Math.ceil((y + h + m) / 64) * 64);
  const sw = x1 - x0, sh = y1 - y0;
  if (tileSrc.width !== sw || tileSrc.height !== sh) { tileSrc.width = sw; tileSrc.height = sh; }
  const t = tileSrc.getContext('2d'); t.imageSmoothingQuality = 'high';
  t.clearRect(0, 0, sw, sh);
  const k = imgW / fullW;
  t.drawImage(img, x0 * k, y0 * k, sw * k, sh * k, 0, 0, sw, sh);
  render(tileSrc, sw, sh, sw, sh, Object.assign({}, o, { scale, refLong: Math.max(fullW, fullH), ox: x0, oy: y0 }));
  ctx.drawImage(glc, x - x0, y - y0, w, h, dx, dy, w, h);
}
function doRender(){
  if (!M) return;
  if (M.type === 'image') {
    const ctx = cGraded.getContext('2d');
    if (S.zoom) {
      const dpr = Math.min(devicePixelRatio || 1, 3);
      const w = Math.min(Math.round(frame.clientWidth * dpr), 1600, M.w), h = Math.min(Math.round(frame.clientHeight * dpr), 1600, M.h);
      S.zx = Math.min(Math.max(0, S.zx), M.w - w); S.zy = Math.min(Math.max(0, S.zy), M.h - h);
      const x = Math.round(S.zx), y = Math.round(S.zy);
      if (cGraded.width !== w || cGraded.height !== h) { cGraded.width = cOrig.width = w; cGraded.height = cOrig.height = h; }
      cOrig.getContext('2d').drawImage(M.img, x, y, w, h, 0, 0, w, h);
      renderRegion(M.img, M.w, M.h, M.w, M.h, x, y, w, h, 1, ctx, 0, 0, opts(1, Math.max(M.w, M.h)));
    } else {
      render(M.prev, M.pw, M.ph, M.pw, M.ph, opts(M.pw / M.w, Math.max(M.pw, M.ph)));
      ctx.drawImage(glc, 0, 0);
    }
  } else if (M.type === 'video') drawVideoPreview();
}
/* Thumbnails: each look rendered on the user's own photo */
let thumbsDirty = false, thumbBusy = false, thumbTimer = 0;
const looksVisible = () => $('#tp-looks').classList.contains('on');
/* Look thumbnails are drawn after the preview has painted (and only while the Looks tab is showing) */
function queueThumbs(){
  thumbsDirty = true; clearTimeout(thumbTimer);
  thumbTimer = setTimeout(async () => { await nextFrame(); await nextFrame(); renderThumbs(); }, M && M.type === 'video' ? 250 : 0);
}
async function renderThumbs(){
  if (thumbBusy || !M || !looksVisible()) return; thumbBusy = true;
  try {
    while (thumbsDirty && M && looksVisible()) {
      thumbsDirty = false;
      const base = M.type === 'image' ? M.prev : M.thumbSrc; const bw = base.width, bh = base.height;
      const tw = bw >= bh ? 176 : Math.round(176 * bw / bh), th = bw >= bh ? Math.round(176 * bh / bw) : 176;
      const small = downscaleCanvas(base, bw, bh, tw, th);
      for (const p of presets) {
        if (thumbsDirty) break;
        const c = cardEls[p.id]?.querySelector('canvas'); if (!c) continue;
        c.width = tw; c.height = th;
        render(small, tw, th, tw, th, { preset: p, intensity: 1, adj: ADJ0, sharp: { amount: 0, radius: 1, thr: 2, clarity: 0 }, glow: p.glow || 0, scale: tw / (M.w || bw), refLong: Math.max(tw, th) });
        c.getContext('2d').drawImage(glc, 0, 0); c.hidden = false; c.previousElementSibling.hidden = true;
        await new Promise((r) => setTimeout(r, 24));
      }
    }
  } finally { thumbBusy = false; if (perf.start && !thumbsDirty && looksVisible() && perf.thumbs === undefined) perf.thumbs = Math.round(performance.now() - perf.start); schedule(); }
}

/* ================= Photo export ================= */
function canvasOK(w, h){
  try { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (!x) return false; x.fillStyle = '#fff'; x.fillRect(w - 1, h - 1, 1, 1); const ok = x.getImageData(w - 1, h - 1, 1, 1).data[0] === 255; c.width = c.height = 0; return ok; } catch (e) { return false; }
}
function setProg(p, txt){ $('#prog').hidden = false; $('#progBar').style.width = (p * 100) + '%'; $('#progTxt').textContent = txt; }
let lastBlob = null, lastName = '';
function showResult(blob, name, meta, thumbCanvas){
  lastBlob = blob; lastName = name; $('#result').hidden = false; $('#resName').textContent = name; $('#resMeta').textContent = meta;
  if (M.lastUrl) URL.revokeObjectURL(M.lastUrl); M.lastUrl = URL.createObjectURL(blob);
  $('#btnDl').href = M.lastUrl; $('#btnDl').download = name;
  const img = $('#resThumb'); if (thumbCanvas) img.src = thumbCanvas.toDataURL('image/jpeg', 0.7); img.hidden = !thumbCanvas;
  $('#btnSave').textContent = IS_IOS ? 'Share / Save to Photos' : (blob.type.startsWith('video') ? 'Save video' : 'Save / Share');
}
$('#btnSave').addEventListener('click', async () => {
  if (!lastBlob) return;
  const f = new File([lastBlob], lastName, { type: lastBlob.type });
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  $('#btnDl').click();
});
$('#btnExport').addEventListener('click', async () => {
  if (!M || M.type !== 'image') return; const btn = $('#btnExport'); btn.disabled = true; $('#result').hidden = true;
  try {
    let W = M.w, H = M.h, scale = 1, note = '';
    if (!canvasOK(W, H)) {
      scale = Math.sqrt(15.8e6 / (W * H)); W = Math.floor(W * scale); H = Math.floor(H * scale);
      note = `This browser can’t hold a ${M.w}×${M.h} canvas, so the export was reduced to ${W}×${H}.`;
    }
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const ctx = out.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const T = IS_TOUCH ? 1024 : 2048; const nx = Math.ceil(W / T), ny = Math.ceil(H / T), total = nx * ny; let n = 0;
    const o = opts(scale, Math.max(W, H));
    setProg(0, 'Grading…');
    for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
      await tick();
      const x = tx * T, y = ty * T, w = Math.min(T, W - x), h = Math.min(T, H - y);
      renderRegion(M.img, M.w, M.h, W, H, x, y, w, h, scale, ctx, x, y, o);
      n++; setProg(n / total, `Grading… ${Math.round(n / total * 100)}%`);
    }
    setProg(1, 'Encoding JPEG…'); await tick();
    const blob = await new Promise((res) => out.toBlob(res, 'image/jpeg', 0.95));
    if (!blob) throw new Error('Your browser could not encode the image.');
    const th = document.createElement('canvas'); th.width = 128; th.height = Math.round(128 * H / W) || 128; th.getContext('2d').drawImage(out, 0, 0, th.width, th.height);
    out.width = out.height = 0;
    $('#prog').hidden = true;
    showResult(blob, `${M.name}_graded.jpg`, `${W} × ${H} · ${(blob.size / 1048576).toFixed(1)} MB`, th);
    $('#exNote').textContent = (note ? note + ' ' : '') + 'Colours are saved as sRGB. EXIF data is not copied.';
  } catch (err) { console.error(err); $('#prog').hidden = true; toast(err.message || 'Export failed', 6000); }
  btn.disabled = false;
});

/* ================= Video ================= */
let vidUrl = null, audioCtx = null, audioGain = null, audioDest = null, audioSrc = null, exporting = false, stopReq = false;
function fmtT(s){ s = Math.max(0, s || 0); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }
function teardownVideo(){ try { vid.pause(); } catch (e) {} if (vidUrl) { URL.revokeObjectURL(vidUrl); vidUrl = null; } vid.removeAttribute('src'); vid.load(); }
function pickMime(){
  if (typeof MediaRecorder === 'undefined') return [];
  const isSafari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);
  const c = [['video/mp4;codecs=avc1.640028,mp4a.40.2', 'mp4', 'MP4 (H.264)'], ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4', 'MP4 (H.264)'], ['video/mp4;codecs=avc1,mp4a.40.2', 'mp4', 'MP4 (H.264)'],
             ['video/webm;codecs=vp9,opus', 'webm', 'WebM (VP9)'], ['video/webm;codecs=vp8,opus', 'webm', 'WebM (VP8)'], ['video/webm', 'webm', 'WebM']];
  if (isSafari) c.splice(3, 0, ['video/mp4', 'mp4', 'MP4']);
  const ok = c.filter((x) => MediaRecorder.isTypeSupported(x[0]));
  const seen = new Set(); return ok.filter((x) => (seen.has(x[2]) ? false : (seen.add(x[2]), true)));
}
async function openVideo(file){
  frame.hidden = false; $('#empty').hidden = true; setBusy(true, 'Reading video…'); teardownVideo();
  vidUrl = URL.createObjectURL(file); vid.src = vidUrl; vid.muted = true; vid.loop = true; vid.playbackRate = 1;
  const slow = setTimeout(() => setBusy(true, 'Still reading… big clips and iPhone HEVC (.MOV) can take a while. H.264 MP4 opens fastest.'), 3500);
  vid.onloadedmetadata = () => setBusy(true, 'Getting the first frame…');
  vid.onprogress = () => { try { const b = vid.buffered; if (vid.duration && b.length) setBusy(true, 'Reading video… ' + Math.min(99, Math.round(b.end(b.length - 1) / vid.duration * 100)) + '%'); } catch (e) {} };
  try {
    await new Promise((res, rej) => { vid.onloadeddata = res; vid.onerror = () => rej(new Error('This browser can’t play that video. Try an H.264 MP4 (on iPhone, Settings › Camera › Formats › Most Compatible).')); });
  } finally { clearTimeout(slow); vid.onloadeddata = vid.onerror = vid.onloadedmetadata = vid.onprogress = null; }
  perf.loaded = Math.round(performance.now() - perf.start);
  const w = vid.videoWidth, h = vid.videoHeight;
  if (!w || !h) throw new Error('This browser can’t decode the picture of this video, only the sound. This is usually an iPhone HEVC/H.265 .MOV on Windows. Use an H.264 MP4, or on iPhone choose Settings › Camera › Formats › Most Compatible.');
  const [pw, ph] = previewDims(w, h);
  const thumbSrc = document.createElement('canvas'); thumbSrc.width = 240; thumbSrc.height = Math.max(1, Math.round(240 * h / w)); thumbSrc.getContext('2d').drawImage(vid, 0, 0, thumbSrc.width, thumbSrc.height);
  M = { type: 'video', name: file.name.replace(/\.[^.]+$/, '') || 'video', w, h, dw: w, dh: h, pw, ph, thumbSrc, url: vidUrl, dur: vid.duration };
  cOrig.hidden = true; vid.hidden = false; cGraded.width = pw; cGraded.height = ph;
  $('#exPhoto').hidden = true; $('#exVideo').hidden = false; $('#vbar').hidden = false; stage.classList.add('hasv'); $('#btnSound').hidden = false; $('#btnSound').textContent = '🔇';
  $('#btnPlay').textContent = 'Play';
  const fmts = pickMime(); const sel = $('#vidFmt'); sel.innerHTML = '';
  fmts.forEach((f, i) => { const o = document.createElement('option'); o.value = i; o.textContent = f[2]; sel.appendChild(o); });
  M.fmts = fmts;
  $('#vInfo').textContent = `${w} × ${h} · ${fmtT(M.dur)} · original speed`;
  const warn = [];
  if (IS_IOS) warn.push('Video export on iPhone/iPad is experimental. For the most reliable result, export clips from Chrome or Edge on a PC.');
  else warn.push('Works best in Chrome or Edge on a PC.');
  if (!fmts.length || typeof HTMLCanvasElement.prototype.captureStream !== 'function') warn.push('This browser can’t record video, so export is unavailable here. You can still preview the grade.');
  if (Math.max(w, h) > 2200) warn.push('4K clips need a decent GPU and take as long as the clip lasts.');
  $('#vidWarn').textContent = warn.join(' ');
  $('#btnExportV').disabled = !fmts.length;
  afterOpen(); queueThumbs(); startVideoLoop();
  toast(IS_IOS ? 'Video is best on PC Chrome/Edge — preview works here' : 'Video loaded', 3000);
}
function drawVideoPreview(){
  if (!M || M.type !== 'video' || vid.readyState < 2 || exporting) return;
  render(vid, M.w, M.h, M.pw, M.ph, opts(M.pw / M.w, Math.max(M.pw, M.ph)));
  cGraded.getContext('2d').drawImage(glc, 0, 0); if (perf.start && perf.preview === undefined) perf.preview = Math.round(performance.now() - perf.start);
  $('#scrub').value = M.dur ? (vid.currentTime / M.dur * 1000) : 0; $('#vtime').textContent = fmtT(vid.currentTime);
}
let vloop = false;
function startVideoLoop(){
  if (vloop) return; vloop = true;
  const step = () => { if (!M || M.type !== 'video') { vloop = false; return; } if (!vid.paused) drawVideoPreview(); nxt(); };
  const nxt = () => ('requestVideoFrameCallback' in vid) ? vid.requestVideoFrameCallback(step) : requestAnimationFrame(step);
  nxt(); vid.addEventListener('seeked', () => schedule());
}
$('#btnPlay').addEventListener('click', async () => { if (!M || M.type !== 'video') return; if (vid.paused) { await vid.play().catch(() => {}); $('#btnPlay').textContent = 'Pause'; } else { vid.pause(); $('#btnPlay').textContent = 'Play'; } });
$('#scrub').addEventListener('input', (e) => { if (M && M.type === 'video') { vid.currentTime = (+e.target.value / 1000) * M.dur; } });
$('#btnSound').addEventListener('click', () => { vid.muted = !vid.muted; if (audioGain) audioGain.gain.value = vid.muted ? 0 : 1; $('#btnSound').textContent = vid.muted ? '🔇' : '🔊'; });
$('#btnStopV').addEventListener('click', () => { stopReq = true; });
$('#btnExportV').addEventListener('click', async () => {
  if (!M || M.type !== 'video' || exporting) return;
  const fmt = M.fmts[+$('#vidFmt').value] || M.fmts[0]; if (!fmt) return;
  exporting = true; stopReq = false; $('#btnExportV').disabled = true; $('#btnStopV').hidden = false; $('#result').hidden = true;
  const w = M.w - (M.w % 2), h = M.h - (M.h % 2);
  const rec = document.createElement('canvas'); rec.width = w; rec.height = h; const rctx = rec.getContext('2d');
  const prevMuted = vid.muted;
  try {
    vid.pause(); vid.loop = false; vid.playbackRate = 1; vid.defaultPlaybackRate = 1;
    vid.currentTime = 0; await new Promise((r) => { const f = () => { vid.removeEventListener('seeked', f); r(); }; vid.addEventListener('seeked', f); if (vid.currentTime === 0) setTimeout(r, 60); });
    // audio: route element audio into the recording only (silent to speakers)
    const Ctx = window.AudioContext || window.webkitAudioContext; let aTrack = [];
    if (Ctx) {
      if (!audioCtx) { audioCtx = new Ctx(); audioSrc = audioCtx.createMediaElementSource(vid); audioGain = audioCtx.createGain(); audioDest = audioCtx.createMediaStreamDestination(); audioSrc.connect(audioGain); audioGain.connect(audioCtx.destination); audioSrc.connect(audioDest); }
      await audioCtx.resume(); vid.muted = false; audioGain.gain.value = 0; aTrack = audioDest.stream.getAudioTracks();
    }
    const stream = rec.captureStream(); aTrack.forEach((t) => stream.addTrack(t));
    const bps = Math.round(Math.min(40e6, Math.max(5e6, w * h * 30 * 0.15)));
    const mr = new MediaRecorder(stream, { mimeType: fmt[0], videoBitsPerSecond: bps, audioBitsPerSecond: 160000 });
    const chunks = []; mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise((r) => (mr.onstop = r));
    const o = opts(w / M.w, Math.max(w, h)); const gctx = cGraded.getContext('2d');
    let finished = false; const ended = new Promise((r) => vid.addEventListener('ended', () => { finished = true; r(); }, { once: true }));
    const draw = () => { render(vid, M.w, M.h, w, h, o); rctx.drawImage(glc, 0, 0); gctx.drawImage(rec, 0, 0, cGraded.width, cGraded.height); };
    draw(); mr.start(500); await vid.play();
    const loop = () => {
      if (finished || stopReq) return;
      draw(); const p = vid.currentTime / M.dur; setProg(p, `Recording… ${fmtT(vid.currentTime)} / ${fmtT(M.dur)}`);
      ('requestVideoFrameCallback' in vid) ? vid.requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
    };
    loop();
    await Promise.race([ended, new Promise((r) => { const iv = setInterval(() => { if (stopReq) { clearInterval(iv); r(); } }, 150); ended.then(() => clearInterval(iv)); })]);
    vid.pause(); draw(); await tick(); mr.stop(); await done;
    const blob = new Blob(chunks, { type: fmt[0].split(';')[0] });
    if (!blob.size) throw new Error('Nothing was recorded.');
    const th = document.createElement('canvas'); th.width = 128; th.height = Math.round(128 * h / w); th.getContext('2d').drawImage(rec, 0, 0, th.width, th.height);
    $('#prog').hidden = true;
    showResult(blob, `${M.name}_graded.${fmt[1]}`, `${w} × ${h} · ${fmtT(M.dur)} · ${(blob.size / 1048576).toFixed(1)} MB${stopReq ? ' (stopped early)' : ''}`, th);
    $('#exNote').textContent = 'Recorded at the clip’s normal speed with the original audio. If it plays back choppy, close other tabs and try again.';
  } catch (err) { console.error(err); $('#prog').hidden = true; toast(err.message || 'Video export failed', 7000); }
  vid.loop = true; vid.muted = prevMuted; if (audioGain) audioGain.gain.value = prevMuted ? 0 : 1; vid.currentTime = 0; rec.width = rec.height = 0;
  exporting = false; $('#btnExportV').disabled = false; $('#btnStopV').hidden = true; $('#btnPlay').textContent = 'Play'; schedule();
});

/* ================= Saved settings ================= */
/* Stored on this device only (localStorage). Falls back to memory-only when the browser blocks storage. */
const KEY_SAVED = 'cgs.saved.v1', KEY_LAST = 'cgs.last.v1', LUT_PREFIX = 'cgs.lut.';
const store = (() => {
  let ls = null; const mem = {};
  try { ls = window.localStorage; ls.setItem('cgs.probe', '1'); ls.removeItem('cgs.probe'); } catch (e) { ls = null; }
  return {
    persistent: !!ls,
    get(k){ try { if (ls) return ls.getItem(k); return k in mem ? mem[k] : null; } catch (e) { return null; } },
    set(k, v){ if (!ls) { mem[k] = v; return true; } try { ls.setItem(k, v); return true; } catch (e) { return false; } },
    del(k){ try { if (ls) ls.removeItem(k); else delete mem[k]; } catch (e) {} },
    keys(){ try { if (!ls) return Object.keys(mem); const o = []; for (let i = 0; i < ls.length; i++) o.push(ls.key(i)); return o; } catch (e) { return []; } },
  };
})();
function readJSON(k, d){ try { const t = store.get(k); return t ? JSON.parse(t) : d; } catch (e) { return d; } }
function hashStr(s){
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b + c, 2246822519) ^ (b >>> 13); }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
function encodeLut(lut){
  const n = lut.size ** 3, u = new Uint8Array(n * 6), dv = new DataView(u.buffer);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) dv.setUint16((i * 3 + c) * 2, Math.max(0, Math.min(65535, Math.round(lut.data[i * 4 + c] * 65535))), true);
  let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
  return btoa(s);
}
const validLut = (o) => !!o && Number.isInteger(o.size) && o.size >= 2 && o.size <= 65 && typeof o.b64 === 'string' && o.b64.length === o.size ** 3 * 8 && /^[A-Za-z0-9+/=]+$/.test(o.b64);
/* record of a loaded custom LUT: {name,size,b64,sig} (cached on the preset) */
function lutRecOf(p){
  if (!p._lut) { const b64 = encodeLut(p.customLut); p._lut = { name: p.name, size: p.customLut.size, b64, sig: hashStr(b64) + p.customLut.size }; }
  return p._lut;
}
/* Uploaded LUTs live in IndexedDB (room for 65-point LUTs, unlike localStorage). libLuts mirrors what is stored. */
const libLuts = new Map(); let libOK = true;
const lutDB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => { try { const q = indexedDB.open('cgs-luts', 1); q.onupgradeneeded = () => q.result.createObjectStore('luts', { keyPath: 'sig' }); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error || new Error('IndexedDB error')); q.onblocked = () => rej(new Error('IndexedDB blocked')); } catch (e) { rej(e); } }));
  const tx = (mode, fn) => open().then((db) => new Promise((res, rej) => { const t = db.transaction('luts', mode); const r = fn(t.objectStore('luts')); t.oncomplete = () => res(r && r.result); t.onerror = t.onabort = () => rej(t.error || new Error('IndexedDB error')); }));
  return { all: () => tx('readonly', (s) => s.getAll()), put: (rec) => tx('readwrite', (s) => s.put(rec)), del: (sig) => tx('readwrite', (s) => s.delete(sig)) };
})();
async function saveToLibrary(rec){
  try { await lutDB.put(rec); libLuts.set(rec.sig, rec); try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {} return true; } catch (e) { return false; }
}
function putLut(rec){ if (libLuts.has(rec.sig)) return true; const k = LUT_PREFIX + rec.sig; if (store.get(k) !== null) return true; return store.set(k, JSON.stringify({ name: rec.name, size: rec.size, b64: rec.b64 })); }
function getLut(sig){ const lb = libLuts.get(sig); if (lb) return { name: String(lb.name || 'Custom LUT').slice(0, 60), size: lb.size, b64: lb.b64, sig }; const o = readJSON(LUT_PREFIX + sig, null); return validLut(o) ? { name: String(o.name || 'Custom LUT').slice(0, 60), size: o.size, b64: o.b64, sig } : null; }
function loadSaved(){ const l = readJSON(KEY_SAVED, []); return Array.isArray(l) ? l.filter((x) => x && typeof x.name === 'string') : []; }
function writeSaved(list){ return store.set(KEY_SAVED, JSON.stringify(list)); }
function gcLuts(){
  const refs = new Set(); for (const s of loadSaved()) if (s.lutSig) refs.add(s.lutSig);
  const last = readJSON(KEY_LAST, null); if (last && last.lutSig) refs.add(last.lutSig);
  for (const k of store.keys()) if (k.startsWith(LUT_PREFIX) && !refs.has(k.slice(LUT_PREFIX.length))) store.del(k);
}
/* Current look + intensity + glow + adjustments + sharpening as plain data */
function snapshot(){
  const p = curPreset(), st = { preset: p.customLut ? 'custom' : p.id, intensity: S.ints[S.preset] ?? 100, glow: S.glow, adj: { ...S.adj }, sharp: { ...S.sharp } };
  if (p.customLut) { const rec = lutRecOf(p); st.lutSig = rec.sig; st.lutName = rec.name; st.lutOK = putLut(rec); }
  return st;
}
const cleanNum = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
function customPresetFor(rec, quiet){
  const ex = presets.find((p) => p.customLut && p._lut && p._lut.sig === rec.sig); if (ex) return ex.id;
  const id = 'custom_' + Date.now() + '_' + Math.floor(Math.random() * 1e4);
  presets.push({ id, name: rec.name, note: libLuts.has(rec.sig) ? 'Your saved LUT' : 'Your LUT', mode: 1, customLut: decodeEmbeddedLut(rec.b64, rec.size), glow: 0, swatch: ['#555a66', '#aab0bd'], _lut: rec });
  if (!quiet) { buildCards(); thumbsDirty = true; renderThumbs(); } return id;
}
/* Apply saved data to the live controls (values are range-checked) */
function applySettings(st){
  let id = 'natural', lutMissing = false;
  if (st.lutSig) { const rec = getLut(st.lutSig); if (rec) id = customPresetFor(rec); else lutMissing = true; }
  else if (presets.some((p) => p.id === st.preset && !p.customLut)) id = st.preset;
  S.ints[id] = cleanNum(st.intensity, 0, 100, 100);
  for (const k in ADJ0) { const a = sliderApi[k]; S.adj[k] = cleanNum(st.adj && st.adj[k], a.min, a.max, 0); a.set(S.adj[k]); }
  for (const k in SHARP0) { const a = sliderApi[k]; S.sharp[k] = cleanNum(st.sharp && st.sharp[k], a.min, a.max, SHARP0[k]); a.set(S.sharp[k]); }
  selectPreset(id);
  S.glow = cleanNum(st.glow, 0, 60, 0); sliderApi.glow.set(S.glow); schedule();
  return { lutMissing };
}
/* --- persist "last used" automatically (debounced); Reset just changes the live state, which is saved like any edit --- */
var settingsReady = false, lastTimer = 0;
function persistLastSoon(){ if (!settingsReady || !store.persistent) return; clearTimeout(lastTimer); lastTimer = setTimeout(persistLast, 400); }
function persistLast(){ try { const s = snapshot(); delete s.lutOK; if (!store.set(KEY_LAST, JSON.stringify(s))) return; gcLuts(); } catch (e) {} }
addEventListener('pagehide', () => { if (settingsReady && store.persistent) { clearTimeout(lastTimer); persistLast(); } });

/* --- Saved settings UI --- */
const slistBox = $('#slist'); let armed = null, armTimer = 0;
function summarize(st){
  const p = presets.find((x) => x.id === st.preset && !x.customLut);
  const look = st.lutSig ? (st.lutName || 'Custom LUT') + ' (your LUT)' : (p ? p.name : 'Natural Pro');
  const parts = [look]; if (p && p.mode === 0) {} else if (+st.intensity !== 100) parts.push(Math.round(st.intensity) + '%');
  const n = Object.values(st.adj || {}).filter((v) => +v !== 0).length; if (n) parts.push(n + ' adjustment' + (n > 1 ? 's' : ''));
  parts.push('sharpen ' + Math.round((st.sharp && st.sharp.amount) ?? 0) + '%');
  if (st.glow > 0) parts.push('glow ' + Math.round(st.glow));
  return parts.join(' · ');
}
function renderSaved(){
  const list = loadSaved(); slistBox.innerHTML = '';
  $('#savedCount').textContent = list.length ? list.length + ' saved' : '';
  $('#savedEmpty').hidden = list.length > 0;
  $('#btnExpSet').disabled = !list.length;
  for (const st of list) {
    const row = document.createElement('div'); row.className = 'sitem';
    const ap = document.createElement('button'); ap.className = 'sapply'; ap.type = 'button'; ap.title = 'Apply ' + st.name;
    const nm = document.createElement('b'); nm.textContent = st.name; const sm = document.createElement('small'); sm.textContent = summarize(st); ap.append(nm, sm);
    ap.addEventListener('click', () => {
      const r = applySettings(st);
      toast(r.lutMissing ? 'Applied “' + st.name + '”, but its custom LUT is no longer stored, so Natural Pro is used.' : 'Applied “' + st.name + '”' + (M ? '' : '. Open a photo or video to see it.'), r.lutMissing ? 5200 : 2600);
    });
    const acts = document.createElement('div'); acts.className = 'sacts';
    const mkb = (label, key, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost small'; b.dataset.act = key; b.textContent = (armed && armed.id === st.id && armed.key === key) ? 'Tap again' : label; b.addEventListener('click', fn); acts.appendChild(b); return b; };
    const twoTap = (key, fn) => () => {
      if (armed && armed.id === st.id && armed.key === key) { clearTimeout(armTimer); armed = null; fn(); return; }
      armed = { id: st.id, key }; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; renderSaved(); }, 3000); renderSaved();
    };
    mkb('Update', 'update', twoTap('update', () => {
      const s = snapshot(); const all = loadSaved(); const i = all.findIndex((x) => x.id === st.id); if (i < 0) return;
      all[i] = Object.assign({}, entryFrom(s, st.name), { id: st.id }); finish(all, s, 'Updated “' + st.name + '” with your current settings');
    }));
    mkb('Rename', 'rename', () => {
      const nn = cleanName(window.prompt('Rename this saved setting', st.name)); if (!nn || nn === st.name) return;
      const all = loadSaved(); if (all.some((x) => x.id !== st.id && x.name.toLowerCase() === nn.toLowerCase())) { toast('You already have a saved setting called “' + nn + '”'); return; }
      const e = all.find((x) => x.id === st.id); if (!e) return; e.name = nn; if (!writeSaved(all)) toast('Browser storage is full'); renderSaved();
    });
    mkb('Delete', 'delete', twoTap('delete', () => { const all = loadSaved().filter((x) => x.id !== st.id); writeSaved(all); gcLuts(); renderSaved(); toast('Deleted “' + st.name + '”', 2200); }));
    row.append(ap, acts); slistBox.appendChild(row);
  }
}
const cleanName = (n) => (typeof n === 'string' ? n.replace(/\s+/g, ' ').trim().slice(0, 40) : '');
function entryFrom(s, name){ const e = { id: 's' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name, preset: s.preset, intensity: s.intensity, glow: s.glow, adj: s.adj, sharp: s.sharp, t: Date.now() };
  if (s.lutSig) { if (s.lutOK) { e.lutSig = s.lutSig; e.lutName = s.lutName; } else e.preset = 'natural'; } return e; }
function finish(all, s, msg){
  if (!writeSaved(all)) { toast('Could not save: your browser storage is full. Delete a saved setting or use Export.', 6000); renderSaved(); return false; }
  gcLuts(); renderSaved();
  toast(s.lutSig && !s.lutOK ? msg + '. Your custom LUT was too big for browser storage, so Natural Pro is saved instead.' : msg, s.lutSig && !s.lutOK ? 6000 : 2800); return true;
}
function saveCurrent(){
  const all = loadSaved(); let name = cleanName($('#saveName').value);
  if (!name) { let i = all.length + 1; while (all.some((x) => x.name.toLowerCase() === ('my look ' + i))) i++; name = 'My look ' + i; }
  const s = snapshot(), e = entryFrom(s, name), i = all.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
  if (i >= 0) { e.id = all[i].id; all[i] = e; } else all.unshift(e);
  if (all.length > 100) all.length = 100;
  if (finish(all, s, (i >= 0 ? 'Updated “' : 'Saved “') + name + '”')) $('#saveName').value = '';
}
$('#btnSaveSet').addEventListener('click', saveCurrent);
$('#saveName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveCurrent(); e.target.blur(); } });

/* --- Export / import: a small .json file --- */
function exportSettings(){
  const list = loadSaved(); if (!list.length) { toast('Nothing to export yet. Save a setting first.'); return; }
  const out = list.map((st) => { const o = { name: st.name, preset: st.preset, intensity: st.intensity, glow: st.glow, adj: st.adj, sharp: st.sharp };
    if (st.lutSig) { const l = getLut(st.lutSig); if (l) o.lut = { name: l.name, size: l.size, b64: l.b64 }; else o.preset = 'natural'; } return o; });
  const blob = new Blob([JSON.stringify({ app: 'colour-grade-studio', version: 1, exported: new Date().toISOString(), settings: out }, null, 1)], { type: 'application/json' });
  const name = 'Colour_Grade_Studio_settings.json', f = new File([blob], name, { type: 'application/json' });
  const dl = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); toast('Exported ' + out.length + ' setting' + (out.length > 1 ? 's' : '') + ' to ' + name, 4200); };
  if (IS_IOS && navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f] }).catch((e) => { if (!e || e.name !== 'AbortError') dl(); });
  else dl();
}
async function importSettings(file){
  if (!file) return;
  try {
    if (file.size > 40e6) throw new Error('That file is too big to be a settings file');
    let data = JSON.parse(await file.text()); const arr = Array.isArray(data) ? data : data && data.settings;
    if (!Array.isArray(arr)) throw new Error('This is not a Colour Grade Studio settings file');
    const all = loadSaved(); let added = 0, updated = 0, skipped = 0, lutsLost = 0;
    for (const raw of arr.slice(0, 200)) {
      const name = cleanName(raw && raw.name); if (!name || typeof raw !== 'object') { skipped++; continue; }
      const s = { preset: raw.preset, intensity: cleanNum(raw.intensity, 0, 100, 100), glow: cleanNum(raw.glow, 0, 60, 0), adj: {}, sharp: {} };
      for (const k in ADJ0) s.adj[k] = cleanNum(raw.adj && raw.adj[k], sliderApi[k].min, sliderApi[k].max, 0);
      for (const k in SHARP0) s.sharp[k] = cleanNum(raw.sharp && raw.sharp[k], sliderApi[k].min, sliderApi[k].max, SHARP0[k]);
      if (raw.lut) {
        if (validLut(raw.lut)) { const rec = { name: String(raw.lut.name || 'Custom LUT').slice(0, 60), size: raw.lut.size, b64: raw.lut.b64, sig: hashStr(raw.lut.b64) + raw.lut.size }; s.preset = 'custom'; s.lutSig = rec.sig; s.lutName = rec.name; s.lutOK = putLut(rec); }
        else { s.preset = 'natural'; lutsLost++; }
      }
      if (!s.lutSig && !PRESETS.some((p) => p.id === s.preset)) s.preset = 'natural';
      const e = entryFrom(s, name); if (s.lutSig && !s.lutOK) lutsLost++;
      const i = all.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
      if (i >= 0) { e.id = all[i].id; all[i] = e; updated++; } else { all.push(e); added++; }
    }
    if (!added && !updated) throw new Error('No saved settings found in that file');
    if (!writeSaved(all)) throw new Error('Your browser storage is full, so the settings could not be added');
    gcLuts(); renderSaved();
    toast('Imported ' + added + ' new' + (updated ? ', updated ' + updated : '') + (skipped ? ', skipped ' + skipped : '') + (lutsLost ? '. ' + lutsLost + ' custom LUT(s) could not be stored.' : ''), 4500);
  } catch (err) { toast(err instanceof SyntaxError ? 'That file is not a settings file' : err.message, 5000); }
}
$('#btnExpSet').addEventListener('click', exportSettings);
$('#impSet').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; importSettings(f); });
$('#savedNote').textContent = store.persistent ? 'Saved on this device only. Use Export to move them to another device or keep a backup. Your last-used settings come back when you reopen the page.' : 'This browser is blocking storage, so saved settings only last until you close the page. Use Export to keep a copy.';
if (!store.persistent) $('#savedNote').classList.add('warnnote');
renderSaved();
/* --- Remove a saved uploaded LUT (two taps) --- */
var rmArmed = false, rmTimer = 0;
function resetRemoveBtn(){ rmArmed = false; clearTimeout(rmTimer); const b = $('#btnRemoveLut'); if (b) b.textContent = 'Remove this saved LUT'; }
$('#btnRemoveLut').addEventListener('click', async () => {
  const p = curPreset(); if (!p || !p.customLut) return;
  if (!rmArmed) { rmArmed = true; $('#btnRemoveLut').textContent = 'Tap again to remove “' + p.name + '”'; clearTimeout(rmTimer); rmTimer = setTimeout(resetRemoveBtn, 3500); return; }
  resetRemoveBtn();
  const rec = lutRecOf(p); const used = loadSaved().some((s) => s.lutSig === rec.sig);
  let kept = true;
  if (used) { const k = LUT_PREFIX + rec.sig; if (store.get(k) === null) store.set(k, JSON.stringify({ name: rec.name, size: rec.size, b64: rec.b64 })); kept = store.get(k) !== null; }
  if (libLuts.has(rec.sig)) { try { await lutDB.del(rec.sig); libLuts.delete(rec.sig); } catch (e) { toast('Could not remove it from this browser. Try again.', 4000); return; } }
  const i = presets.indexOf(p); if (i >= 0) presets.splice(i, 1);
  const rc = lutCache.get(p.id); if (rc) { try { gl.deleteTexture(rc.tex); } catch (e) {} lutCache.delete(p.id); }
  delete cardEls[p.id]; buildCards(); selectPreset('natural'); thumbsDirty = true; renderThumbs();
  if (store.persistent) persistLast(); gcLuts();
  toast('Removed “' + p.name + '”' + (used ? (kept ? '. Saved settings that use it still work.' : '. Saved settings that used it will fall back to Natural Pro.') : ''), 4500);
});
/* --- Restore saved LUT cards, then the last-used settings --- */
(async () => {
  try {
    const all = await Promise.race([lutDB.all(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
    const good = (all || []).filter(validLut).sort((a, b) => (a.added || 0) - (b.added || 0));
    for (const r of good) { libLuts.set(r.sig, r); customPresetFor({ sig: r.sig, name: String(r.name || 'My LUT').slice(0, 60), size: r.size, b64: r.b64, added: r.added }, true); }
    if (good.length) { buildCards(); thumbsDirty = true; renderThumbs(); }
  } catch (e) { libOK = false; console.warn('LUT library unavailable', e); $('#lutNote').textContent = 'This browser is blocking storage, so a LUT you load only lasts until you close the page.'; $('#lutNote').classList.add('warnnote'); }
  if (store.persistent) { const last = readJSON(KEY_LAST, null); if (last && typeof last === 'object') { try { applySettings(last); } catch (e) { console.error(e); } } }
  settingsReady = true; window.__cgsReady = true;
})();

// test / debug hook
window.__cgs = { S, get M(){ return M; }, selectPreset, openFile, presets, schedule, renderThumbs, glc, HAS_FLOAT, MAX_TEX, perf, store, snapshot, applySettings, loadSaved, libLuts };
})();
