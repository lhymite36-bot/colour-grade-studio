# Colour Grade Studio

Professional, natural film-style colour grading and sharpening for **photos and video** — 100 % in your browser (WebGL2). Nothing is uploaded, there is no server, no API and no cost.

**Use it:** open the GitHub Pages link of this repo, or just open `index.html` (it is one self-contained file: inline JS/CSS, LUT data embedded).

## Features
- Photo upload (JPEG/PNG; HEIC where the browser can decode it — iPhone Safari converts HEIC to JPEG when you pick from Photos), before/after split slider, hold-to-see-original, **1:1 (100 %)** view to judge sharpening.
- Looks (each with an intensity slider, plus a soft-glow slider): **Natural Pro**, **Street Film**, **Lush Nature**, **Dusk Glow**, and the 3 cinematic 33-point 3D LUTs (**Teal & Orange**, **Moody Film**, **Golden Warm**, parsed from `luts/*.cube`, applied on the GPU). You can also load your own `.cube`.
- Manual: exposure, contrast, highlights, shadows, temperature, tint, saturation, vibrance.
- Sharpening: unsharp mask (amount / radius / threshold) on luminance only with a halo limiter and shadow/highlight protection, plus **Clarity** (local mid-tone contrast).
- Full-resolution export (JPEG q0.95), tiled so 12 MP / 24 MP+ photos don't crash phones; Share sheet on iOS ("Save Image"), download elsewhere.
- Video (best on PC Chrome/Edge): grade + sharpen a clip, exported at normal speed with the original audio (MP4/H.264 where the browser can encode it, otherwise WebM).

## House style
Balance first → soft filmic S-curve on mids/highlights with protected original shadows → soft highlight roll-off → subtle warm/cool split → targeted, never-neon secondaries. No vignette, no halos.

## Build
`python3 build.py` assembles `index.html` from `src/` and `luts/`.
