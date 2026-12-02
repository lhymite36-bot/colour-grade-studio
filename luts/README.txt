Cinematic LUTs for Rec.709 video
=================================

Three original 33-point 3D LUTs (.cube) for normal (Rec.709) video,
not log. They are subtle on purpose, so they look professional rather
than over-filtered.

Files
-----
Cinematic_TealOrange.cube
    Cool teal shadows, warm skin and highlights that protect skin
    tones, a gentle S-curve, and slightly lifted blacks.

Cinematic_MoodyFilm.cube
    Desaturated and filmic, with a soft highlight roll-off,
    green-cyan shadows, and slightly faded blacks.

Cinematic_GoldenWarm.cube
    Warm golden-hour tone with soft contrast and a gentle
    highlight roll-off.

These LUTs expect Rec.709 / Video footage. Do not apply them to
Apple Log, Blackmagic RAW, or other log footage unless you first
convert that footage to Rec.709 (or use a log-to-Rec.709 LUT).
Use only one look at a time; do not stack them.

Import into Blackmagic Camera (iPhone)
--------------------------------------
1. AirDrop or copy Cinematic_LUTs.zip to your iPhone and open it
   in the Files app. Tap the zip to extract it, then keep the
   three .cube files (for example in Files > On My iPhone, or in
   iCloud Drive). If a file still has a cloud icon, download it
   to the phone before importing.

2. Open the Blackmagic Camera app. Check that color space is set
   to Rec.709 / Video, not Apple Log.

3. Open Settings (gear icon) and go to LUTs (sometimes labelled
   LUTs Manager or LUT Selection, depending on the app version).

4. Tap Import LUT, browse to the .cube file in Files, and select it.

5. Choose the LUT you just imported and turn on Display LUT (or
   the display LUT control in the camera view) so you can see the
   look on screen while you shoot.

Applying the LUT to the recorded clip
-------------------------------------
In Settings > LUTs there may also be a "Record LUT to Clip"
option. If you turn this on, the app bakes the look into the
recorded video. Leave it off if you want a clean Rec.709 original
and prefer to add the look later.

If your version of the app cannot bake the LUT into the clip, you
can apply the same .cube file in an editor such as CapCut or
DaVinci Resolve:

- DaVinci Resolve: in the Color page, open the LUT panel and
  import the .cube, or apply it from a node's LUT menu. These
  are Rec.709 creative looks, so use them on Rec.709 clips (or
  after a log-to-Rec.709 conversion), at 100% intensity, then
  tweak to taste.

- CapCut: import the .cube as a custom LUT / color preset on the
  clip (the exact menu name varies by version) and lower the
  strength if you want an even softer look.

Tips
----
- Preview the look with Display LUT on before you record.
- If a .cube will not import, make sure the zip was extracted and
  that the filename still ends in .cube (not .cube.txt).
- Blackmagic Camera accepts industry-standard 17-point and
  33-point 3D LUT files; these are 33-point.

- iPhone shoots HDR (HLG) by default. These LUTs are for Rec.709 / SDR,
  so in Blackmagic Camera set the color space to Rec.709 or Video, not
  HDR or Apple Log. If you are using the built-in iPhone Camera app,
  turn off HDR Video in Settings > Camera > Record Video before you
  shoot, or convert the clip to Rec.709 before applying the LUT.
