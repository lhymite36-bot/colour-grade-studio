# Colour Grade Studio

Professional, natural film-style colour grading and sharpening for **photos and video** — 100 % in your browser (WebGL2). Nothing is uploaded, there is no server, no API and no cost.

**Use it:** open the GitHub Pages link of this repo, or just open `index.html` (it is one self-contained file: inline JS/CSS, LUT data embedded).

## Features
- Photo upload (JPEG/PNG; HEIC where the browser can decode it — iPhone Safari converts HEIC to JPEG when you pick from Photos), before/after split slider, hold-to-see-original, **1:1 (100 %)** view to judge sharpening.
- Looks (each with an intensity slider, plus a soft-glow slider): **Natural Pro**, **Street Film**, **Lush Nature**, **Dusk Glow**, **Dreamcore** (faded milky blacks, soft haze, film grain and lilac highlights, from a Lightroom dreamcore recipe; colour/tone-only .cube in extras/Dreamcore.cube), and the 3 cinematic 33-point 3D LUTs (**Teal & Orange**, **Moody Film**, **Golden Warm**, parsed from `luts/*.cube`, applied on the GPU). You can also load your own `.cube` (up to 65 points): it is saved on the device automatically (IndexedDB) and stays as a look card after you close the page. Select it and tap **Remove this saved LUT** to delete it.
- Manual: exposure, contrast, highlights, shadows, temperature, tint, saturation, vibrance.
- Sharpening: unsharp mask (amount / radius / threshold) on luminance only with a halo limiter and shadow/highlight protection, plus **Clarity** (local mid-tone contrast).
- **Saved settings** (Looks tab): name and save your current look, intensity, glow, adjustments and sharpening (including a loaded custom .cube LUT). Tap one to apply it, rename, update or delete it. Stored on the device (localStorage); **Export file / Import file** moves them between iPhone and PC. Last-used settings are restored when you reopen the page. If the browser blocks storage, settings last for the session and Export still works.
- Full-resolution export (JPEG q0.95), tiled so 12 MP / 24 MP+ photos don't crash phones; Share sheet on iOS ("Save Image"), download elsewhere.
- Video (best on PC Chrome/Edge): grade + sharpen a clip, exported at normal speed with the original audio (MP4/H.264 where the browser can encode it, otherwise WebM). Opening a video shows the preview first and draws the look thumbnails afterwards; the preview is sized to your screen (export always uses the full clip). iPhone HEVC .MOV may not decode on Windows: use H.264 MP4.

## House style
Balance first → soft filmic S-curve on mids/highlights with protected original shadows → soft highlight roll-off → subtle warm/cool split → targeted, never-neon secondaries. No vignette, no halos.

## Build
`python3 build.py` assembles `index.html` from `src/` and `luts/`.
