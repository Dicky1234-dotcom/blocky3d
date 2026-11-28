// Everything in the edit is a pure function of time t (seconds), so every frame is deterministic.
// Beat grid matches scripts/make_beat.py: 120 BPM -> one beat every 0.5 s (30 frames @ 60 fps).

export const FPS = 60;
export const DURATION_S = 15;
export const WIDTH = 1080;
export const HEIGHT = 1920;

export const BEAT = 0.5;
export const BUILD_START = 9.5;
export const IMPACT = 11.0;
export const MEET_T = 8.0;

export type V3 = [number, number, number];

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const lerp3 = (a: V3, b: V3, p: number): V3 => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];
export const easeInOutCubic = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
export const easeOutCubic = (p: number) => 1 - Math.pow(1 - p, 3);
export const easeInOutSine = (p: number) => -(Math.cos(Math.PI * p) - 1) / 2;
export const easeOutBack = (p: number, s = 1.9) => 1 + (s + 1) * Math.pow(p - 1, 3) + s * Math.pow(p - 1, 2);
export const range = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

export const inBuild = (t: number) => t >= BUILD_START && t < IMPACT;

/** 1 on every kick, decaying quickly. Silent during the build. */
export const beatEnv = (t: number) => {
  if (inBuild(t)) return 0;
  return Math.exp(-(((t % BEAT) + BEAT) % BEAT) * 10);
};

/** The big hit at IMPACT. */
export const impactEnv = (t: number) => (t >= IMPACT ? Math.exp(-(t - IMPACT) * 3.5) : 0);
export const buildProg = (t: number) => (inBuild(t) ? range(t, BUILD_START, IMPACT) : 0);

/** Smooth deterministic noise in [-1, 1]. */
export const noise1 = (x: number, seed = 0) =>
  0.6 * Math.sin(x * 1.7 + seed * 12.9) + 0.3 * Math.sin(x * 3.9 + seed * 4.1) + 0.1 * Math.sin(x * 9.3 + seed * 7.7);

export const mulberry32 = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
};

// ---------------------------------------------------------------- characters

export type Expression = "neutral" | "smile" | "cheer";

export type Pose = {
  pos: V3;
  rotY: number;
  walkPhase: number;
  walkAmp: number;
  armL: { x: number; z: number };
  armR: { x: number; z: number };
  headY: number;
  /** squash & stretch: vertical scale (volume preserved in x/z) */
  scaleY: number;
  expr: Expression;
  blink: boolean;
  /** secondary motion for long hair, radians */
  hair: number;
  /** explicit leg angles (rotation.x); default is the walk swing */
  legL?: number;
  legR?: number;
  /** whole-body lean / spin (rotation.z) for dance poses */
  lean?: number;
};

const START_X = 16;
const END_X = 1.0;
const HOLD_X = 0.72;

const walkX = (t: number, side: -1 | 1) => {
  const p = clamp(t / MEET_T);
  const travelled = 1 - Math.pow(1 - p, 1.6);
  return side * lerp(START_X, END_X, travelled);
};

const hopPhase = (t: number) => (t >= IMPACT && t < 13.75 ? ((t - IMPACT) % BEAT) / BEAT : -1);

/** side -1 = "Kai" walking in from the left, +1 = "Juno" walking in from the right. */
export const poseAt = (t: number, side: -1 | 1): Pose => {
  const wx = walkX(t, side);
  const speed = Math.abs(walkX(t + 0.01, side) - wx) / 0.01; // units / s
  const travelled = Math.abs(wx - side * START_X);
  const walkAmp = clamp(speed / 2.4);
  const walkPhase = travelled * 2.6;

  // During the build they step in and hold hands, then step back out to turn for the drop.
  const stepIn = easeInOutCubic(range(t, 9.45, 9.85)) * (1 - easeInOutCubic(range(t, 10.55, 10.85)));
  const x = lerp(wx, side * HOLD_X, stepIn);

  // Facing: toward each other while walking, then turn to camera just before the impact.
  const facingIn = side === -1 ? Math.PI / 2 : -Math.PI / 2;
  const facingCam = side === -1 ? 0.45 : -0.45;
  let rotY = lerp(facingIn, facingCam, easeInOutCubic(range(t, 10.6, 11.0)));
  // crane-up ending: turn back toward each other
  rotY = lerp(rotY, facingIn * 0.8, easeInOutCubic(range(t, 13.6, 14.3)));

  let y = 0;
  let armL = { x: 0, z: 0.06 };
  let armR = { x: 0, z: -0.06 };

  // Waves after meeting: Kai first, Juno one beat later.
  const waveStart = side === -1 ? 8.25 : 8.75;
  const wave = range(t, waveStart, waveStart + 0.25) * (1 - range(t, 9.3, 9.55));
  if (wave > 0) {
    // right arm up and out (model faces +z, its right side is -x)
    armR = { x: 0, z: lerp(-0.06, -2.55 + 0.35 * Math.sin(t * 14), wave) };
  }

  // Hand hold: Kai's right hand and Juno's left hand reach forward (both on the camera side).
  if (stepIn > 0) {
    // arm forward: shoulders sit 0.375 toward camera, arms 0.75 long -> hands meet at x ~ 0
    if (side === -1) armR = { x: -1.3 * stepIn, z: -0.06 };
    else armL = { x: -1.3 * stepIn, z: 0.06 };
  }

  // Build: anticipation crouch, bouncing faster as the snare roll speeds up.
  const bp = buildProg(t);
  if (bp > 0) y -= 0.1 * bp * (0.5 + 0.5 * Math.sin(t * (12 + bp * 30)));

  // Impact onward: hop on every beat with both arms up, until the crane-up.
  let scaleY = 1;
  let hair = 0.12 * Math.sin(walkPhase * 2) * walkAmp;
  const ph = hopPhase(t);
  if (ph >= 0) {
    y += 0.55 * Math.sin(Math.PI * ph);
    const up = easeOutCubic(range(t, IMPACT, IMPACT + 0.15));
    const pump = 0.25 * Math.sin(Math.PI * ph);
    armL = { x: 0, z: up * (2.7 - pump) };
    armR = { x: 0, z: -up * (2.7 - pump) };
    // squash on landing / take-off, stretch in the air
    const ground = Math.min(ph, 1 - ph);
    scaleY = 1 - 0.18 * Math.exp(-Math.pow(ground / 0.07, 2)) + 0.09 * Math.sin(Math.PI * ph);
    // hair flips up on the way down, settles on the way up
    hair = -0.55 * Math.cos(Math.PI * ph);
  } else if (t >= 13.75) {
    const down = 1 - easeOutCubic(range(t, 13.75, 14.2));
    armL = { x: 0, z: 2.5 * down };
    armR = { x: 0, z: -2.5 * down };
  }
  // anticipation squash in the build
  if (bp > 0) scaleY *= 1 - 0.06 * bp;

  const headY = t > MEET_T && t < 9.45 ? 0.12 * Math.sin(t * 2 + (side === 1 ? 1 : 0)) : 0;

  const expr: Expression = ph >= 0 ? "cheer" : t > 8.15 ? "smile" : "neutral";
  const blink = expr !== "cheer" && ((t + (side === 1 ? 1.1 : 0) + 10) % 2.6) < 0.11;

  return { pos: [x, y, 0], rotY, walkPhase, walkAmp, armL, armR, headY, scaleY, expr, blink, hair };
};

/** Seconds since the most recent hop landing (for dust puffs), or -1. */
export const sinceLanding = (t: number) => {
  if (t < IMPACT + BEAT) return -1;
  if (t > 13.75 + 0.6) return -1;
  const since = (t - IMPACT) % BEAT;
  return t - since >= 13.75 + 0.01 ? -1 : since;
};

// ---------------------------------------------------------------- camera

export type CamState = { pos: V3; target: V3; fov: number; roll: number };

const shot = (t: number): CamState => {
  if (t < 3) {
    // S1 drone fly-in over the street, settling on Kai
    const p = easeInOutCubic(range(t, 0, 3));
    const kx = walkX(t, -1);
    return {
      pos: lerp3([-34, 20, 30], [kx - 5.5, 3.2, 8.5], p),
      target: lerp3([-2, 5, -8], [kx + 1.2, 1.6, 0], p),
      fov: lerp(58, 52, p),
      roll: lerp(-0.12, 0, p),
    };
  }
  if (t < 5) {
    // S2 side tracking shot on Kai (low, lamp posts pass in the foreground)
    const p = range(t, 3, 5);
    const kx = walkX(t, -1);
    return {
      pos: [kx + 2.6 - p * 0.8, 1.7, 7.8 - p * 0.6],
      target: [kx + 0.7, 1.15, 0],
      fov: 46,
      roll: 0,
    };
  }
  if (t < 7) {
    // S3 mirrored tracking shot on Juno
    const p = range(t, 5, 7);
    const jx = walkX(t, 1);
    return {
      pos: [jx - 2.6 + p * 0.8, 1.7, 7.8 - p * 0.6],
      target: [jx - 0.7, 1.15, 0],
      fov: 46,
      roll: 0,
    };
  }
  if (t < IMPACT) {
    // S4 orbit around the meeting point, tightening through the build
    const p = range(t, 7, IMPACT);
    const ang = lerp(-0.7, 0.55, easeInOutSine(p));
    const r = lerp(9.5, 6.0, easeInOutCubic(p));
    const h = lerp(3.4, 2.2, p);
    return {
      pos: [Math.sin(ang) * r, h, Math.cos(ang) * r],
      target: [0, 2.3, 0],
      fov: lerp(56, 52, p),
      roll: 0,
    };
  }
  if (t < 13.5) {
    // S5 low hero shot for the slam
    const p = easeOutCubic(range(t, IMPACT, 13.5));
    return {
      pos: [0.25, lerp(0.45, 0.65, p), lerp(8.2, 7.0, p)],
      target: [0, 2.9, 0],
      fov: 64,
      roll: 0,
    };
  }
  // S6 crane up and back to reveal the city
  const p = easeInOutCubic(range(t, 13.5, 15));
  return {
    pos: lerp3([0.25, 0.65, 7.0], [3, 15, 19], p),
    target: lerp3([0, 2.9, 0], [0, 4, -10], p),
    fov: lerp(64, 55, p),
    roll: lerp(0, 0.05, p),
  };
};

/** `smooth` drops the instant per-beat punch-in (used for motion-blur reprojection, so punches stay crisp). */
export const cameraAt = (t: number, smooth = false): CamState => {
  const s = shot(t);
  // beat punch-in on every kick, big punch on the impact
  const fov = s.fov - (smooth ? 0 : 1.6 * beatEnv(t)) - 9 * impactEnv(t) + 3 * buildProg(t);
  // shake: tension during the build, a hard jolt on the impact
  const amp = 0.05 * buildProg(t) + 0.35 * impactEnv(t);
  const pos: V3 = [
    s.pos[0] + amp * noise1(t * 40, 1),
    s.pos[1] + amp * noise1(t * 43, 2),
    s.pos[2] + amp * 0.5 * noise1(t * 37, 3),
  ];
  return { ...s, pos, fov, roll: s.roll + 0.04 * impactEnv(t) * noise1(t * 30, 4) };
};

// ---------------------------------------------------------------- shots, focus, light leaks

export const SHOT_CUTS = [0, 3, 5, 7, IMPACT, 13.5, DURATION_S];

/** [start, end] of the shot containing t (used to stop motion blur smearing across cuts). */
export const shotBounds = (t: number): [number, number] => {
  for (let i = 0; i < SHOT_CUTS.length - 1; i++) {
    if (t >= SHOT_CUTS[i] && t < SHOT_CUTS[i + 1]) return [SHOT_CUTS[i], SHOT_CUTS[i + 1]];
  }
  return [SHOT_CUTS[SHOT_CUTS.length - 2], DURATION_S];
};

/** Depth-of-field target + blur strength for each shot. */
export const focusAt = (t: number): { target: V3; bokeh: number } => {
  const k = poseAt(t, -1).pos;
  const j = poseAt(t, 1).pos;
  if (t < 3) return { target: [k[0], 1.5, 0], bokeh: lerp(0, 2.2, easeInOutCubic(range(t, 1.5, 3))) };
  if (t < 5) return { target: [k[0], 1.4, 0], bokeh: 3.2 };
  if (t < 7) return { target: [j[0], 1.4, 0], bokeh: 3.2 };
  if (t < 13.5) return { target: [0, 1.6, 0], bokeh: 2.6 };
  return { target: [0, 1.6, 0], bokeh: lerp(2.6, 0.6, easeInOutCubic(range(t, 13.5, 15))) };
};

/** Warm light-leak flashes on the cuts and the impact. */
export const leakAt = (t: number) => {
  let v = 0;
  for (const c of [3, 5, 7, 13.5]) if (t >= c) v = Math.max(v, Math.exp(-(t - c) * 7) * 0.55);
  if (t >= IMPACT) v = Math.max(v, Math.exp(-(t - IMPACT) * 2.2));
  return v;
};
