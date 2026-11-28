// Demo storyboard on the synthesized 120 BPM test beat (public/beat.wav -> public/analysis.json).
// 30 beats = 15 s: theater -> drone dive -> street walk -> pier -> build (dolly zoom) -> drop -> crane out.
import analysis from "../../public/analysis.json";
import { Analysis } from "../director/grid";
import { Storyboard } from "../director/types";

const H = Math.PI; // facing -z

export const demo: Storyboard = {
  id: "demo",
  analysis: analysis as Analysis,
  audio: "beat.wav",
  shots: [
    {
      // 1. Diorama stage: curtains open, marquee lights up letter by letter, push in and fly through the stage
      set: "theater", beats: 6, out: "fly",
      camera: { kind: "push", from: [0, 2.4, 14], to: [0, 2.6, 6.2], target: [[0, 6.4, -1], [0, 2.4, -2.5]], fov: [56, 46] },
      kai: { kind: "wave", at: [-1.1, 1, -2.4], face: 0.35, delayBeats: 2 },
      juno: { kind: "wave", at: [1.1, 1, -2.4], face: -0.35, delayBeats: 3 },
      lyric: { lines: ["MEET", "ME"], style: "marquee", pos: [0, 9.1, 0.62], rotY: 0, size: 0.13, startBeat: 0.5, per: 0.375 },
      focus: [0, 2.2, -2.4], bokeh: 1.6,
    },
    {
      // 2. FPV drone dive down the street, banking into the turn
      set: "street", beats: 4, out: "whip",
      camera: { kind: "fpv", path: [[-30, 17, 22], [-20, 10, 14], [-11, 5, 9], [-5, 2.6, 6.5], [-2, 1.9, 5.6]], lookAhead: 0.1, bank: 1.6, fov: 66 },
      kai: { kind: "walk", from: [-12, 0, 0], to: [-5, 0, 0] },
      juno: { kind: "walk", from: [12, 0, 0], to: [5, 0, 0] },
      petals: true, focus: "kai", bokeh: 1.2,
    },
    {
      // 3. They meet; the facade behind them lights up window by window
      set: "street", beats: 4, out: "blocks",
      camera: { kind: "push", from: [0.6, 1.7, 8.2], to: [0.3, 1.5, 6.4], target: [0, 1.9, 0], fov: [50, 48] },
      kai: { kind: "walk", from: [-5, 0, 0], to: [-1, 0, 0], easeOut: true },
      juno: { kind: "walk", from: [5, 0, 0], to: [1, 0, 0], easeOut: true },
      lyric: { lines: ["ON THE", "CORNER"], style: "wall", pos: [0, 4.4, -2.9], rotY: 0, size: 0.12, startBeat: 0.5, per: 0.25 },
      petals: true, bokeh: 2.2,
    },
    {
      // 4. Night pier: sitting on the edge, legs swinging, speech bubble pops
      set: "pier", beats: 5, out: "whip",
      camera: { kind: "orbit", center: [0, 1.3, -12], radius: [8.8, 6.4], height: [2.9, 2.0], angle: [-0.9, 1.35], fov: 50 },
      kai: { kind: "sit", at: [-0.45, 0.7, -12.05], face: H },
      juno: { kind: "sit", at: [0.45, 0.7, -12.05], face: H },
      lyric: { lines: ["WHAT", "YOU SAY?"], style: "bubble", pos: [0.7, 3.05, -12.2], size: 0.045, startBeat: 0.75, per: 0.25 },
      hearts: { atBeat: 2.5, origin: [0, 0.2, -12.2] },
      focus: [0, 1.4, -12], bokeh: 2.8,
    },
    {
      // 5. The build: holding hands, dolly zoom (background stretches while they stay the same size)
      set: "street", beats: 3, out: "flash",
      camera: { kind: "dollyZoom", target: [0, 1.3, 0], dir: [0.25, 0.1, 1], dist: [13, 4.4], frameHeight: 5.2 },
      kai: { kind: "hold", at: [-0.72, 0, 0], face: Math.PI / 2, hand: "right" },
      juno: { kind: "hold", at: [0.72, 0, 0], face: -Math.PI / 2, hand: "left" },
      focus: [0, 1.4, 0], bokeh: 2.6, blur: 0.6,
    },
    {
      // 6. THE DROP: speed ramp, confetti cannons, lyric assembles from flying cubes
      set: "street", beats: 5,
      camera: { kind: "push", from: [0.2, 0.5, 8.2], to: [0.2, 0.7, 7.0], target: [0, 2.9, 0], fov: [64, 62] },
      kai: { kind: "cheer", at: [-0.9, 0, 0], face: 0.4 },
      juno: { kind: "cheer", at: [0.9, 0, 0], face: -0.4 },
      lyric: { lines: ["TO", "NIGHT!"], style: "build", pos: [0, 4.6, -2.2], size: 0.16, startBeat: 0, per: 0.125 },
      ramp: { atBeat: 0, beats: 1, speed: 0.2 },
      confettiAtDrop: true, petals: true, bokeh: 2.4,
    },
    {
      // 7. Crane out while they dance
      set: "street", beats: 3,
      camera: { kind: "crane", from: [0.25, 0.8, 7.0], to: [3, 15, 19], target: [[0, 2.9, 0], [0, 4, -10]], fov: [62, 55] },
      kai: { kind: "dance", at: [-0.9, 0, 0], face: 0.3 },
      juno: { kind: "dance", at: [0.9, 0, 0], face: -0.3, seed: 1 },
      lyric: { lines: ["TO", "NIGHT!"], style: "pop", pos: [0, 4.6, -2.2], size: 0.16, startBeat: -0.01, per: 0 },
      petals: true, bokeh: 1.0,
    },
  ],
};
