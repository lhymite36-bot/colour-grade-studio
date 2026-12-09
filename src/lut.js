/* ---------- .cube parsing + embedded LUT decode ---------- */
function parseCube(text){
  let size = 0, dmin = [0,0,0], dmax = [1,1,1]; const vals = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const parts = line.split(/\s+/);
    const k = parts[0].toUpperCase();
    if (k === 'LUT_3D_SIZE') size = parseInt(parts[1], 10);
    else if (k === 'DOMAIN_MIN') dmin = parts.slice(1,4).map(Number);
    else if (k === 'DOMAIN_MAX') dmax = parts.slice(1,4).map(Number);
    else if (k === 'LUT_1D_SIZE') throw new Error('1D LUTs are not supported (use a 3D .cube)');
    else if (/^[-+0-9.]/.test(line)) { vals.push(+parts[0], +parts[1], +parts[2]); }
  }
  if (size > 65) throw new Error('LUT size ' + size + ' is too big (65 points or less)');
  if (!size || size < 2 || vals.length !== size*size*size*3 || vals.some((v) => !Number.isFinite(v))) throw new Error('Not a valid 3D .cube file');
  const out = new Float32Array(size*size*size*4);
  for (let i = 0, n = size*size*size; i < n; i++) {
    for (let c = 0; c < 3; c++) out[i*4+c] = (vals[i*3+c] - 0) ; // domain assumed 0..1
    out[i*4+3] = 1;
  }
  return { size, data: out };
}
function decodeEmbeddedLut(b64, size){
  const bin = atob(b64); const n = size*size*size;
  const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const dv = new DataView(u.buffer);
  const out = new Float32Array(n*4);
  for (let i = 0; i < n; i++) {
    out[i*4]   = dv.getUint16((i*3)*2, true)   / 65535;
    out[i*4+1] = dv.getUint16((i*3+1)*2, true) / 65535;
    out[i*4+2] = dv.getUint16((i*3+2)*2, true) / 65535;
    out[i*4+3] = 1;
  }
  return { size, data: out };
}
