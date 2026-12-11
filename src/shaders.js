/* ---------- GLSL shaders (WebGL2 / GLSL ES 3.00) ---------- */
const VS = `#version 300 es
out vec2 vUv;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FS_COPY = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 oC;
uniform sampler2D uT;
void main(){ oC = texture(uT, vUv); }`;

const FS_BLUR = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 oC;
uniform sampler2D uT; uniform vec2 uStep; uniform float uSigma;
void main(){
  int R = int(min(ceil(uSigma * 3.0), 30.0));
  float inv = 1.0 / (2.0 * uSigma * uSigma);
  vec4 acc = texture(uT, vUv); float wsum = 1.0;
  for (int i = 1; i <= 30; i++) {
    if (i > R) break;
    float fi = float(i);
    float w = exp(-fi * fi * inv);
    acc += w * (texture(uT, vUv + uStep * fi) + texture(uT, vUv - uStep * fi));
    wsum += 2.0 * w;
  }
  oC = acc / wsum;
}`;

/* Grade pass: balance -> preset look (parametric film grade or 3D LUT) -> manual tone controls.
   Works on sRGB-encoded input, outputs sRGB-encoded RGB + luma in alpha. */
const FS_GRADE = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 vUv; out vec4 oC;
uniform sampler2D uSrc; uniform sampler3D uLut;
uniform int uMode; uniform float uInt; uniform vec2 uLutP;
uniform float uExp, uTemp, uTint, uCon, uHi, uSh, uSat, uVib;
uniform vec2 uPTT; uniform vec3 uLGG; uniform vec2 uBC; uniform vec3 uLook;
uniform float uChroma; uniform vec2 uLvs; uniform vec4 uSplit; uniform vec4 uTeal;
uniform vec2 uProt; uniform int uNSec; uniform vec4 uHT;
uniform vec4 uSecH[4]; uniform vec4 uSecL[4]; uniform vec3 uSecE[4];
const vec3 LW = vec3(0.2126, 0.7152, 0.0722);

vec3 s2l(vec3 c){ c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 l2s(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
float sm(float x){ return x * x * (3.0 - 2.0 * x); }

vec3 lin2ok(vec3 c){
  float l = 0.4122214708*c.r + 0.5363325363*c.g + 0.0514459929*c.b;
  float m = 0.2119034982*c.r + 0.6806995451*c.g + 0.1073969566*c.b;
  float s = 0.0883024619*c.r + 0.2817188376*c.g + 0.6299787005*c.b;
  l = sign(l) * pow(abs(l), 1.0/3.0); m = sign(m) * pow(abs(m), 1.0/3.0); s = sign(s) * pow(abs(s), 1.0/3.0);
  return vec3(0.2104542553*l + 0.7936177850*m - 0.0040720468*s,
              1.9779984951*l - 2.4285922050*m + 0.4505937099*s,
              0.0259040371*l + 0.7827717662*m - 0.8086757660*s);
}
vec3 ok2lin(vec3 c){
  float l_ = c.x + 0.3963377774*c.y + 0.2158037573*c.z;
  float m_ = c.x - 0.1055613458*c.y - 0.0638541728*c.z;
  float s_ = c.x - 0.0894841775*c.y - 1.2914855480*c.z;
  float l = l_*l_*l_, m = m_*m_*m_, s = s_*s_*s_;
  return vec3( 4.0767416621*l - 3.3077115913*m + 0.2309699292*s,
              -1.2684380046*l + 2.6097574011*m - 0.3413193965*s,
              -0.0041960863*l - 0.7034186147*m + 1.7076147010*s);
}
vec3 fromLCH(float L, float C, float H){ float r = radians(H); return vec3(L, C * cos(r), C * sin(r)); }

vec3 tempTint(vec3 lin, float t, float ti){
  vec3 m = vec3(1.0 + 0.18*t + 0.08*ti, 1.0 - 0.04*t - 0.16*ti, 1.0 - 0.22*t + 0.08*ti);
  vec3 o = lin * m;
  float y0 = dot(lin, LW), y1 = dot(o, LW);
  return y1 > 1e-8 ? o * (y0 / y1) : o;
}
float hueW(float H, float c, float w){
  float d = abs(mod(H - c + 180.0, 360.0) - 180.0);
  return sm(clamp(1.0 - d / max(w, 1e-3), 0.0, 1.0));
}
float cGate(float C, float cmin, float csoft){ return sm(clamp((C - cmin) / max(csoft, 1e-6), 0.0, 1.0)); }
float lGate(float L, float lo, float hi, float soft){
  float a = clamp((L - (lo - soft)) / soft, 0.0, 1.0);
  float b = clamp(((hi + soft) - L) / soft, 0.0, 1.0);
  return sm(a * b);
}
float filmic(float x){
  float y = 0.42 + (x - 0.42) * uLook.x;
  if (uLook.y > 0.0) { float tw = sm(clamp(1.0 - x / 0.14, 0.0, 1.0)); y += uLook.y * tw; }
  if (uLook.z < 1.0 && y > uLook.z) {
    float t = (y - uLook.z) / max(1e-6, 1.15 - uLook.z);
    y = uLook.z + (0.985 - uLook.z) * (1.0 - exp(-1.35 * t));
  }
  return y;
}
vec3 lumaCurve(vec3 e){
  float y = dot(e, LW);
  float y2 = filmic(y);
  float sc = y > 1e-6 ? y2 / y : 1.0;
  float w = clamp(y / 0.02, 0.0, 1.0);
  vec3 dark = vec3(filmic(e.r), filmic(e.g), filmic(e.b));
  return e * sc * w + dark * (1.0 - w);
}

vec3 paramGrade(vec3 srcLin){
  vec3 lin = tempTint(srcLin, uPTT.x, uPTT.y);
  vec3 e = l2s(lin);
  e = max(e * uLGG.z + uLGG.x, 0.0);
  if (abs(uLGG.y - 1.0) > 1e-4) e = pow(e, vec3(1.0 / max(uLGG.y, 1e-3)));
  e = clamp(uBC.y + (e - uBC.y) * uBC.x, 0.0, 1.2);
  e = lumaCurve(e);
  vec3 l2 = s2l(e);
  // global chroma + gentle luma-vs-sat (extremes quieter, midtones keep their colour)
  vec3 lab = lin2ok(l2);
  float ws = clamp(1.0 - lab.x / 0.25, 0.0, 1.0); ws *= ws;
  float wh = clamp((lab.x - 0.75) / 0.25, 0.0, 1.0); wh *= wh;
  float cm = uChroma * (1.0 - uLvs.x * ws - uLvs.y * wh);
  lab.yz *= cm;
  l2 = max(ok2lin(lab), 0.0);
  // warm / cool split tone by luma
  if (abs(uSplit.x) > 1e-5 || abs(uSplit.y) > 1e-5) {
    float y = dot(l2, LW);
    float sw = sm(clamp(1.0 - y / uSplit.z, 0.0, 1.0));
    float hw = sm(clamp((y - uSplit.w) / (1.0 - uSplit.w), 0.0, 1.0));
    vec3 warm = tempTint(l2, uSplit.y, 0.0);
    vec3 cool = tempTint(l2, uSplit.x, 0.0);
    l2 = l2 * (1.0 - hw - sw) + warm * hw + cool * sw;
    l2 = max(l2, 0.0);
  }
  // hue-targeted secondaries + teal-in-greys, in OKLCH
  if (uNSec > 0 || abs(uTeal.x) > 1e-6) {
    vec3 lb = lin2ok(l2);
    float L = lb.x, C = length(lb.yz);
    float H = degrees(atan(lb.z, lb.y)); if (H < 0.0) H += 360.0;
    float dL = 0.0, cmul = 1.0, dH = 0.0;
    for (int i = 0; i < 4; i++) {
      if (i >= uNSec) break;
      float w = hueW(H, uSecH[i].x, uSecH[i].y) * cGate(C, uSecH[i].z, uSecH[i].w) * lGate(L, uSecL[i].x, uSecL[i].y, uSecL[i].z);
      dL += w * uSecE[i].x; cmul += w * (uSecE[i].y - 1.0); dH += w * uSecE[i].z;
    }
    vec3 n = fromLCH(L + dL, C * max(cmul, 0.0), H + dH);
    if (abs(uTeal.x) > 1e-6) {
      float cw = 1.0 - cGate(C, uTeal.y * 0.15, uTeal.y);
      float lw = lGate(L, uTeal.z, uTeal.w, 0.08);
      float w = clamp(cw * lw * abs(uTeal.x) / 0.03, 0.0, 1.0);
      float st = (uTeal.x / 0.03) * w;
      n.y += 0.03 * cos(radians(228.0)) * st; n.z += 0.03 * sin(radians(228.0)) * st;
    }
    l2 = max(ok2lin(n), 0.0);
  }
  // highlight tint: push the brightest tones toward a hue (OKLCH hue deg, chroma amount, L start, L end)
  if (uHT.y > 1e-6) {
    vec3 hb = lin2ok(l2);
    float hw = sm(clamp((hb.x - uHT.z) / max(uHT.w - uHT.z, 1e-3), 0.0, 1.0));
    hb.y += uHT.y * hw * cos(radians(uHT.x)); hb.z += uHT.y * hw * sin(radians(uHT.x));
    l2 = max(ok2lin(hb), 0.0);
  }
  // keep the original shadow density
  if (uProt.x > 0.0) {
    float yO = dot(srcLin, LW);
    float w = sm(clamp(1.0 - yO / uProt.y, 0.0, 1.0)) * uProt.x;
    l2 = mix(l2, srcLin, w);
  }
  return l2s(l2);
}

vec3 toneAdj(vec3 e){
  float y = dot(e, LW);
  float y2 = y;
  y2 += uCon * 0.55 * (y - 0.45) * (1.0 - pow(abs(2.0 * y - 1.0), 3.0));
  y2 += uSh * 2.2 * y * pow(1.0 - y, 3.0);
  y2 += uHi * 2.2 * y * y * y * (1.0 - y);
  y2 = max(y2, 0.0);
  float w = smoothstep(0.0, 0.03, y);
  return max(mix(e + (y2 - y), e * (y2 / max(y, 1e-4)), w), 0.0);
}

void main(){
  vec3 enc = texture(uSrc, vUv).rgb;
  vec3 lin = s2l(enc) * exp2(uExp);
  if (abs(uTemp) > 1e-5 || abs(uTint) > 1e-5) lin = tempTint(lin, uTemp * 0.6, uTint * 0.6);
  vec3 baseEnc = l2s(lin);
  vec3 g = baseEnc;
  if (uMode == 1) {
    vec3 c = clamp(baseEnc, 0.0, 1.0);
    g = texture(uLut, c * uLutP.x + uLutP.y).rgb;
  } else if (uMode == 2) {
    g = paramGrade(lin);
  }
  vec3 e = mix(baseEnc, g, uInt);
  if (abs(uCon) > 1e-5 || abs(uHi) > 1e-5 || abs(uSh) > 1e-5) e = toneAdj(e);
  if (abs(uSat) > 1e-5 || abs(uVib) > 1e-5) {
    vec3 lb = lin2ok(s2l(e));
    float C = length(lb.yz);
    float H = degrees(atan(lb.z, lb.y)); if (H < 0.0) H += 360.0;
    float skin = 1.0 - 0.55 * hueW(H, 55.0, 45.0);
    float vib = 1.0 + uVib * (1.0 - clamp(C / 0.22, 0.0, 1.0)) * skin;
    lb.yz *= max((1.0 + uSat) * vib, 0.0);
    e = l2s(max(ok2lin(lb), 0.0));
  }
  e = clamp(e, 0.0, 1.0);
  oC = vec4(e, dot(e, LW));
}`;

/* Final pass: unsharp mask (luma only, soft threshold, halo limiter, tonal protection),
   clarity (local mid-tone contrast), glow, and triangular dither. */
const FS_FINAL = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 oC;
uniform sampler2D uG, uB1, uB2;
uniform float uAmt, uThr, uClar, uGlow, uGlowThr, uGrain, uGrainSz; uniform vec3 uGO;
uniform int uUseB1, uUseB2;
const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float gnoise(vec2 c){ return hash(c) + hash(c + 7.7) + hash(c + 31.1) - 1.5; }
void main(){
  vec4 g = texture(uG, vUv);
  vec3 rgb = g.rgb; float L = g.a;
  float delta = 0.0;
  if (uUseB1 == 1 && uAmt > 0.0) {
    float d = L - texture(uB1, vUv).a;
    float w = smoothstep(uThr * 0.5, uThr * 1.5 + 1e-4, abs(d));
    const float LIM = 0.09;
    float dd = LIM * tanh(d / LIM);
    float prot = smoothstep(0.0, 0.10, L) * (1.0 - smoothstep(0.90, 1.0, L));
    delta += uAmt * w * dd * prot;
  }
  vec4 b2 = vec4(0.0);
  if (uUseB2 == 1) {
    b2 = texture(uB2, vUv);
    if (uClar != 0.0) {
      float d2 = L - b2.a;
      const float LIM2 = 0.22;
      float mid = 4.0 * L * (1.0 - L);
      delta += uClar * mid * LIM2 * tanh(d2 / LIM2);
    }
  }
  rgb += delta;
  if (uUseB2 == 1 && uGlow > 0.0) {
    vec3 add = max(b2.rgb - vec3(uGlowThr), 0.0) * uGlow * 1.6;
    rgb = 1.0 - (1.0 - clamp(rgb, 0.0, 1.0)) * (1.0 - clamp(add, 0.0, 1.0));
  }
  if (uGrain > 0.0) {
    vec2 gq = vec2(gl_FragCoord.x + uGO.x, uGO.y + (uGO.z - gl_FragCoord.y)) / uGrainSz; vec2 gi = floor(gq); vec2 gf = fract(gq); gf = gf * gf * (3.0 - 2.0 * gf);
    float gn = 1.6 * mix(mix(gnoise(gi), gnoise(gi + vec2(1.0, 0.0)), gf.x), mix(gnoise(gi + vec2(0.0, 1.0)), gnoise(gi + vec2(1.0, 1.0)), gf.x), gf.y);
    float gl = dot(rgb, LW);
    rgb += gn * uGrain * (0.35 + 0.65 * 4.0 * gl * (1.0 - gl));
  }
  float n = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.31) - 1.0;
  rgb += n * (0.9 / 255.0);
  oC = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}`;
