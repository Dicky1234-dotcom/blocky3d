# blocky3d

A 15-second vertical (1080×1920, 60 fps) music edit built entirely in code: a blocky city at dusk, two
original characters, beat-synced camera moves and 3D pixel lyrics. It's rendered with
[Three.js](https://threejs.org) inside [Remotion](https://www.remotion.dev), with no Blender or 3D software
involved.

Every frame is a pure function of time, so any frame renders the same on any machine. That's what
makes the distributed render below possible.

## What's in the scene

- **City:** generated from a seed. Brick, plank and concrete buildings with lit windows, awnings, neon
  signs, flower boxes and rooftop props, plus cherry trees, voxel clouds and a sunset sky.
- **Characters:** blocky rigs with walk cycles, expressions (blink, smile, cheer), squash and stretch on
  the hops, and secondary motion on the hair.
- **Light:** a low sun with shadows, lamp posts with soft light cones, and puddles that reflect the scene.
- **Particles:** falling cherry petals, hearts, a confetti and spark burst on the impact, dust on landings.
- **Post-processing:** ambient occlusion (N8AO), depth of field that follows the characters, camera
  motion blur, bloom, ACES tone mapping, a split-tone grade, chromatic aberration, film grain, and
  light leaks on the cuts.
- **Timeline:** everything is driven by the beat grid in [`src/timeline.ts`](src/timeline.ts).

## Director: storyboard-driven edits from any song

The `Director` composition turns a **song** and a **storyboard** into a video. Every cut, letter pop,
camera bump and light flash comes from the song's analyzed beat grid.

1. **Analyze the track.** This gives you the tempo, beat grid, downbeats, kicks, snares, hats, the build and the drop:
   ```bash
   python scripts/analyze_audio.py public/song.wav public/song.analysis.json
   ```
2. **Write a storyboard** in `src/storyboards/` and register it in `src/storyboards/index.ts`. A storyboard
   is a list of shots measured in **beats**:
   ```ts
   { set: "theater", beats: 6, out: "fly",
     camera: { kind: "push", from: [0, 2.4, 14], to: [0, 2.6, 6.2], target: [0, 3, -2] },
     kai: { kind: "wave", at: [-1.1, 1, -2.4] }, juno: { kind: "wave", at: [1.1, 1, -2.4] },
     lyric: { lines: ["MEET", "ME"], style: "marquee", pos: [0, 9.1, 0.62], per: 0.5 } }
   ```
3. **Preview** in Studio (`npm run dev`, pick *Director*), then render locally or on GitHub (*Actions →
   Render video*, then enter the storyboard id).

| Building block | Options |
|---|---|
| Sets | `street` (block city), `theater` (diorama stage with curtains, marquee, backdrop, seats), `pier` (night water, lanterns, skyline) |
| Cameras | `push`, `orbit`, `track`, `fpv` (spline drone path that banks into turns), `dollyZoom` (vertigo), `crane` |
| Actions | `idle`, `walk`, `wave`, `hold` (hands), `sit` (legs swing over an edge), `cheer` (hops on every beat), `dance` (pose-to-pose on the beat with overshoot) |
| Lyric styles | `marquee` (chasing bulbs that flash on kicks), `wall` (window tiles flicker on), `build` (cubes fly in and assemble, then explode), `bubble` (pixel speech bubble), `pop`, `slam` |
| Transitions | `cut`, `whip` (whip pan hidden in motion blur), `fly` (rush into the target through a fade), `blocks` (pixel block wipe), `flash` |
| Extras | `ramp` (speed ramp that slows and then catches up, so it stays on the beat), `confettiAtDrop`, `hearts`, `petals`, per-shot focus and bokeh |

## Preview (no render needed)

```bash
npm install
python scripts/make_beat.py   # synthesizes public/beat.wav (needs numpy)
npm run dev                   # Remotion Studio: scrub and play in the browser
```

The Studio uses `quality: "preview"`, which leaves out ambient occlusion and anti-aliasing so playback
stays responsive. Switch the prop to `"final"` in the Studio's props panel to see the full look.

## Render

| Where | Command | Notes |
|---|---|---|
| Local GPU | `npx remotion render BlockyTest out/final.mp4 --props='{"quality":"final"}'` | Fastest if you have a decent GPU |
| GitHub Actions | push to `main`, or *Actions → Render video → Run workflow* | 20 parallel CPU jobs. The MP4 shows up as a workflow artifact |
| Kaggle / Colab | [`cloud/blocky3d_render.ipynb`](cloud/blocky3d_render.ipynb) | Free GPU, if Chrome can use it. The notebook checks |

Distributed rendering by hand:

```bash
node scripts/render_chunk.mjs --chunk 0 --chunks 20 --quality final   # repeat for chunks 0..19
node scripts/combine.mjs --out out/blocky_final.mp4
```

## Layout

```
src/timeline.ts    beat grid, character poses, camera shots, focus, light leaks
src/World.tsx      city generator, lamps, puddles, sky, clouds
src/Character.tsx  character rig + expressions
src/Particles.tsx  petals, hearts, confetti, sparks, dust
src/VoxelText.tsx  3D pixel-font lyrics
src/Post.tsx       post-processing chain (preview / final quality)
scripts/           beat synth, stills, GPU check, chunked render + combine
```
