/* ---------- Look presets ----------
   Parameters mirror the hand-built grades (Resolve Color-page order):
   balance -> soft filmic curve (shadows protected) -> split tone -> targeted secondaries. */
const IDENT = {
  ptt:[0,0], lgg:[0,1,1], bc:[1,0.42], look:[1,0,1], chroma:1, lvs:[0,0],
  split:[0,0,0.18,0.45], teal:[0,0.06,0.08,0.85], prot:[0,0.06], sec:[], glow:0,
  ht:[0,0,0.45,0.95], grain:0, soft:0,   /* ht: highlight tint [OKLCH hue, chroma, L from, L to]; grain: film grain amount; soft: negative-clarity haze */
};
const mk = (o) => Object.assign({}, IDENT, o);
/* sec entry: [hueCenter, hueWidth, chromaMin, chromaSoft,  lumaLo, lumaHi, lumaSoft,  dL, chromaMult, dHue] */
const PRESETS = [
  { id:'orig', name:'Original', note:'No look', mode:0, p:IDENT, glow:0, swatch:['#2a2d34','#6b7080'] },
  { id:'natural', name:'Natural Pro', note:'Balanced, soft S-curve, shadows untouched', mode:2, glow:0, swatch:['#6c8f93','#e9b88a'],
    p: mk({ ptt:[0.03,0.004], look:[1.06,0,0.92], chroma:1.07, lvs:[0.15,0.22], split:[-0.02,0.03,0.14,0.5],
            teal:[0.012,0.05,0.08,0.5], prot:[0.9,0.08],
            sec:[[65,35,0.03,0.04, 0.3,0.95,0.1, 0,1.07,-2]] }) },
  { id:'street', name:'Street Film', note:'Golden yellows, rich tail-lights, soft cool haze', mode:2, glow:12, swatch:['#b9893a','#4d6b78'],
    p: mk({ ptt:[0,-0.01], lgg:[0.014,1.015,1.01], bc:[1.03,0.40], look:[1.06,0.016,0.89], chroma:1.01, lvs:[0.08,0.06],
            split:[0.01,-0.045,0.10,0.42], teal:[0.011,0.05,0.12,0.78], prot:[0.75,0.09],
            sec:[[95,38,0.025,0.04, 0.08,0.92,0.07, 0.012,1.10,-6],[38,42,0.04,0.05, 0.20,1.0,0.08, 0.020,1.16,-2]] }) },
  { id:'lush', name:'Lush Nature', note:'Deeper true greens, warm sun / cool shade', mode:2, glow:0, swatch:['#2f6b3a','#b8c76a'],
    p: mk({ ptt:[0.01,-0.03], lgg:[0.008,1,1], bc:[1.05,0.42], look:[1.07,0.01,0.85], chroma:1.02, lvs:[0.08,0.06],
            split:[-0.06,0.07,0.22,0.48], prot:[0.65,0.09],
            sec:[[140,42,0.02,0.03, 0.10,0.86,0.07, -0.016,1.09,4],[115,22,0.03,0.04, 0.45,0.92,0.08, 0.008,1.04,2]] }) },
  { id:'dusk', name:'Dusk Glow', note:'Cool open shadows, warm practicals, soft glow', mode:2, glow:14, swatch:['#3d4a7a','#e0a46a'],
    p: mk({ ptt:[0.02,0], lgg:[0.012,1.01,1], bc:[1.03,0.40], look:[1.06,0.014,0.90], chroma:1.03, lvs:[0.08,0.06],
            split:[-0.03,0.04,0.16,0.52], prot:[0.5,0.08],
            sec:[[138,40,0.02,0.035, 0.08,0.88,0.06, -0.012,1.08,3],[70,40,0.03,0.04, 0.2,1.0,0.1, 0.015,1.10,-4],[330,55,0.008,0.02, 0.35,0.92,0.08, 0,1.12,4]] }) },
  /* Dreamcore: read from the ayitsphotography reel (Lightroom: exp +0.60, con -30, hi -54, sh +34, wh +13, bl +78, temp -8, tint +5, vib +46, sat +49,
     point curve 0->49, 69->60, 111->87, 181->158, 218->209, 255->234, HSL tweaks, highlights hue 286/sat 19, clarity -57, dehaze -22, grain 72, vignette 0). */
  { id:'dreamcore', name:'Dreamcore', note:'Faded milky blacks, soft haze and grain, lilac highlights, juicy greens', mode:2, glow:26, swatch:['#b7a6d9','#f3d5c6'],
    p: mk({ ptt:[-0.05,0.03], lgg:[0,0.88,1.28], bc:[0.741,0.42], look:[0.7693,0.0742,0.9105], chroma:1.22, lvs:[0,0.10],
            sec:[[55,50,0.02,0.04, 0.15,0.95,0.10, 0,0.90,4],[142,45,0.02,0.03, 0.10,0.95,0.10, 0,1.20,0],[195,40,0.015,0.03, 0.10,1.0,0.10, 0,1.14,3],[262,40,0.015,0.03, 0.10,1.0,0.10, 0.02,0.87,0]],
            ht:[305,0.022,0.5,0.95], grain:0.085, soft:-0.5 }) },
  { id:'lut_teal', name:'Teal & Orange', note:'Cinematic LUT', mode:1, lut:'Cinematic_TealOrange', glow:0, swatch:['#2c6c79','#e59a58'] },
  { id:'lut_moody', name:'Moody Film', note:'Cinematic LUT', mode:1, lut:'Cinematic_MoodyFilm', glow:0, swatch:['#35505a','#a99b86'] },
  { id:'lut_golden', name:'Golden Warm', note:'Cinematic LUT', mode:1, lut:'Cinematic_GoldenWarm', glow:0, swatch:['#c98b3c','#f1d19a'] },
];
