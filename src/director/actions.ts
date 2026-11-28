// Character actions -> per-frame poses. Pose-to-pose on the beat with anticipation and overshoot.
import { Expression, Pose, V3, clamp, easeOutBack, easeOutCubic, lerp, lerp3 } from "../timeline";
import { Action } from "./types";
import { Grid } from "./grid";

export type ActCtx = {
  /** seconds into the shot, in scene time (respects speed ramps) */
  tau: number;
  /** shot progress 0..1 (scene time) */
  p: number;
  /** absolute scene time (for idle loops) */
  sceneT: number;
  grid: Grid;
  side: -1 | 1;
};

const base = (pos: V3, rotY: number, expr: Expression, sceneT: number, side: number): Pose => ({
  pos,
  rotY,
  walkPhase: 0,
  walkAmp: 0,
  armL: { x: 0.04 * Math.sin(sceneT * 1.6 + side), z: 0.07 },
  armR: { x: -0.04 * Math.sin(sceneT * 1.6 + side), z: -0.07 },
  headY: 0.08 * Math.sin(sceneT * 0.9 + side * 2),
  scaleY: 1 + 0.012 * Math.sin(sceneT * 2.4 + side), // breathing
  expr,
  blink: expr !== "cheer" && ((sceneT + (side === 1 ? 1.1 : 0) + 10) % 2.6) < 0.11,
  hair: 0.05 * Math.sin(sceneT * 1.3),
});

/** beat phase (0..1) and index at scene time, from the real beat grid */
const beatPhase = (grid: Grid, sceneT: number) => {
  const b = grid.beatAt(sceneT);
  const i = Math.floor(b);
  return { i, ph: b - i };
};

type ArmPose = { l: { x: number; z: number }; r: { x: number; z: number }; lean: number; dy: number; turn: number };
const DANCE: ArmPose[] = [
  { l: { x: 0, z: 2.6 }, r: { x: 0, z: -2.6 }, lean: 0, dy: 0, turn: 0 }, // V arms up
  { l: { x: 0, z: 2.9 }, r: { x: 0.2, z: -0.55 }, lean: 0.12, dy: 0, turn: 0.25 }, // left up, right on hip
  { l: { x: 0.2, z: 0.55 }, r: { x: -1.55, z: -0.1 }, lean: -0.1, dy: 0, turn: -0.3 }, // point forward
  { l: { x: 0, z: 1.5 }, r: { x: 0, z: -1.5 }, lean: 0, dy: -0.1, turn: 0 }, // arms wide, low
];

export const poseFor = (a: Action | undefined, c: ActCtx): Pose | null => {
  if (!a) return null;
  const { tau, p, sceneT, grid, side } = c;
  switch (a.kind) {
    case "idle":
      return base(a.at, a.face ?? 0, "neutral", sceneT, side);

    case "walk": {
      const ease = (q: number) => (a.easeOut ? 1 - Math.pow(1 - q, 1.6) : q);
      const pos = lerp3(a.from, a.to, ease(p));
      const ahead = lerp3(a.from, a.to, ease(clamp(p + 0.01)));
      const dx = a.to[0] - a.from[0], dz = a.to[2] - a.from[2];
      const len = Math.hypot(dx, dz);
      const travelled = Math.hypot(pos[0] - a.from[0], pos[2] - a.from[2]);
      const shotLen = tau / Math.max(1e-3, p);
      const speed = (Math.hypot(ahead[0] - pos[0], ahead[2] - pos[2]) / 0.01) * (len > 0 ? 1 / Math.max(0.5, shotLen) : 0);
      const pose = base(pos, Math.atan2(dx, dz), "neutral", sceneT, side);
      pose.walkPhase = travelled * 2.6;
      pose.walkAmp = clamp(speed / 2.4);
      pose.hair = 0.12 * Math.sin(pose.walkPhase * 2) * pose.walkAmp;
      return pose;
    }

    case "wave": {
      const pose = base(a.at, a.face ?? 0, "smile", sceneT, side);
      const start = grid.beatTime(grid.beatAt(sceneT - tau) + (a.delayBeats ?? 0)) - (sceneT - tau);
      const w = clamp((tau - start) / 0.25);
      if (w > 0) pose.armR = { x: 0, z: lerp(-0.07, -2.55 + 0.35 * Math.sin(sceneT * 14), easeOutCubic(w)) };
      return pose;
    }

    case "hold": {
      const pose = base(a.at, a.face, "smile", sceneT, side);
      const reach = easeOutCubic(clamp(tau / 0.4));
      if (a.hand === "right") pose.armR = { x: -1.3 * reach, z: -0.07 };
      else pose.armL = { x: -1.3 * reach, z: 0.07 };
      return pose;
    }

    case "sit": {
      // `at` is the hip point on the edge; the rig's origin is at the feet (hips are 0.75 above it)
      const pose = base([a.at[0], a.at[1] - 0.75, a.at[2]], a.face ?? 0, "smile", sceneT, side);
      const swing = 0.28 * Math.sin(sceneT * 3.2 + side);
      pose.legL = -0.45 + swing;
      pose.legR = -0.45 - swing;
      pose.armL = { x: 0.2, z: 0.32 }; // hands resting on the deck beside the hips
      pose.armR = { x: 0.2, z: -0.32 };
      pose.scaleY = 1;
      return pose;
    }

    case "cheer": {
      const pose = base(a.at, a.face ?? 0, "cheer", sceneT, side);
      const { ph } = beatPhase(grid, sceneT);
      const y = 0.5 * Math.sin(Math.PI * ph);
      pose.pos = [a.at[0], a.at[1] + y, a.at[2]];
      const pump = 0.25 * Math.sin(Math.PI * ph);
      pose.armL = { x: 0, z: 2.7 - pump };
      pose.armR = { x: 0, z: -(2.7 - pump) };
      const ground = Math.min(ph, 1 - ph);
      pose.scaleY = 1 - 0.18 * Math.exp(-Math.pow(ground / 0.07, 2)) + 0.09 * Math.sin(Math.PI * ph);
      pose.hair = -0.55 * Math.cos(Math.PI * ph);
      return pose;
    }

    case "dance": {
      const pose = base(a.at, a.face ?? 0, "cheer", sceneT, side);
      const { i, ph } = beatPhase(grid, sceneT);
      const seed = (a.seed ?? 0) + (side === 1 ? 2 : 0);
      const cur = DANCE[(((i + seed) % 4) + 4) % 4];
      const prev = DANCE[(((i - 1 + seed) % 4) + 4) % 4];
      // snap into the new pose in the first quarter of the beat, overshooting slightly
      const k = easeOutBack(clamp(ph / 0.25), 2.2);
      const mix = (u: number, v: number) => u + (v - u) * k;
      pose.armL = { x: mix(prev.l.x, cur.l.x), z: mix(prev.l.z, cur.l.z) };
      pose.armR = { x: mix(prev.r.x, cur.r.x), z: mix(prev.r.z, cur.r.z) };
      pose.lean = mix(prev.lean, cur.lean);
      pose.rotY = (a.face ?? 0) + mix(prev.turn, cur.turn);
      // bounce: dip on the beat, rise between beats
      const dip = Math.exp(-ph * 9);
      pose.pos = [a.at[0], a.at[1] + mix(prev.dy, cur.dy) - 0.09 * dip + 0.05 * Math.sin(Math.PI * ph), a.at[2]];
      pose.scaleY = 1 - 0.1 * dip;
      pose.legL = 0.25 * Math.sin(Math.PI * 2 * (i % 2 ? ph : 1 - ph)) * 0.6;
      pose.legR = -(pose.legL ?? 0);
      pose.hair = -0.3 * Math.cos(Math.PI * ph);
      return pose;
    }
  }
};
