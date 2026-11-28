// Resolves a storyboard against the beat grid: shot spans, scene time (speed ramps), cameras,
// transitions, focus, and the Rig the post chain uses for motion blur.
import { CamState, V3, clamp, easeInOutCubic, easeInOutSine, lerp, lerp3, noise1 } from "../timeline";
import { Rig } from "../Post";
import { poseFor } from "./actions";
import { Grid } from "./grid";
import { CameraMove, Shot, Storyboard } from "./types";

export type Span = { i: number; shot: Shot; t0: number; t1: number; b0: number; b1: number };

const WHIP = 0.16; // seconds of whip on each side of a cut
const FLY_OUT = 0.45;
const FLY_IN = 0.3;
const BLOCKS = 0.32;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Catmull-Rom through points, u in [0, 1] */
const spline = (pts: V3[], u: number): V3 => {
  const n = pts.length - 1;
  const x = clamp(u) * n;
  const i = Math.min(n - 1, Math.floor(x));
  const f = x - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
  const c = (a: number, b: number, cc: number, d: number) =>
    0.5 * (2 * b + (-a + cc) * f + (2 * a - 5 * b + 4 * cc - d) * f * f + (-a + 3 * b - 3 * cc + d) * f * f * f);
  return [c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1]), c(p0[2], p1[2], p2[2], p3[2])];
};

export class Plan {
  readonly spans: Span[];
  readonly fx;
  constructor(readonly sb: Storyboard, readonly grid: Grid, readonly duration: number) {
    let b = sb.startBeat ?? 0;
    this.spans = sb.shots.map((shot, i) => {
      const b0 = b;
      const b1 = b + shot.beats;
      b = b1;
      const t0 = i === 0 ? 0 : grid.beatTime(b0);
      const t1 = i === sb.shots.length - 1 ? duration : grid.beatTime(b1);
      return { i, shot, t0, t1, b0, b1 };
    });
    this.fx = grid.fx();
  }

  spanAt(t: number): Span {
    for (const s of this.spans) if (t < s.t1) return s;
    return this.spans[this.spans.length - 1];
  }

  /** Scene time: real time, except inside a speed ramp where it slows then catches up (stays on beat). */
  sceneTime(t: number, s = this.spanAt(t)): number {
    const r = s.shot.ramp;
    if (!r) return t;
    const a = this.grid.beatTime(s.b0 + r.atBeat);
    const b = this.grid.beatTime(s.b0 + r.atBeat + r.beats);
    if (t <= a || t >= b) return t;
    const x = (t - a) / (b - a);
    const warp = r.speed * x + (1 - r.speed) * x * x * x; // slope `speed` at start, fast at the end, warp(1)=1
    return a + (b - a) * warp;
  }

  /** shot-local scene seconds and progress */
  local(t: number, s = this.spanAt(t)) {
    const st = this.sceneTime(t, s);
    const tau = st - s.t0;
    const len = s.t1 - s.t0;
    return { sceneT: st, tau, p: clamp(tau / len) };
  }

  poses(t: number, s = this.spanAt(t)) {
    const { sceneT, tau, p } = this.local(t, s);
    const ctx = { tau, p, sceneT, grid: this.grid };
    return {
      kai: poseFor(s.shot.kai, { ...ctx, side: -1 }),
      juno: poseFor(s.shot.juno, { ...ctx, side: 1 }),
    };
  }

  private subject(t: number, s: Span, who: "kai" | "juno" | "both"): V3 {
    const { kai, juno } = this.poses(t, s);
    const k = kai?.pos ?? juno?.pos ?? [0, 0, 0];
    const j = juno?.pos ?? kai?.pos ?? [0, 0, 0];
    if (who === "kai") return [k[0], 0, k[2]];
    if (who === "juno") return [j[0], 0, j[2]];
    return [(k[0] + j[0]) / 2, 0, (k[2] + j[2]) / 2];
  }

  private move(cm: CameraMove, t: number, s: Span): CamState {
    const { p } = this.local(t, s);
    switch (cm.kind) {
      case "push": {
        const e = easeInOutSine(p);
        const target = Array.isArray(cm.target[0]) ? lerp3((cm.target as [V3, V3])[0], (cm.target as [V3, V3])[1], e) : (cm.target as V3);
        return { pos: lerp3(cm.from, cm.to, e), target, fov: cm.fov ? lerp(cm.fov[0], cm.fov[1], e) : 50, roll: 0 };
      }
      case "orbit": {
        const e = easeInOutSine(p);
        const ang = lerp(cm.angle[0], cm.angle[1], e);
        const r = lerp(cm.radius[0], cm.radius[1], e);
        const h = lerp(cm.height[0], cm.height[1], e);
        return { pos: [cm.center[0] + Math.sin(ang) * r, h, cm.center[2] + Math.cos(ang) * r], target: cm.center, fov: cm.fov ?? 52, roll: 0 };
      }
      case "track": {
        const subj = this.subject(t, s, cm.subject);
        const off = lerp3(cm.offset[0], cm.offset[1], p);
        return { pos: add(subj, off), target: add(subj, cm.look ?? [0, 1.2, 0]), fov: cm.fov ?? 48, roll: 0 };
      }
      case "fpv": {
        const u = easeInOutSine(p);
        const pos = spline(cm.path, u);
        const ahead = spline(cm.path, Math.min(1, u + (cm.lookAhead ?? 0.08)));
        const ahead2 = spline(cm.path, Math.min(1, u + 2 * (cm.lookAhead ?? 0.08)));
        // bank into turns: sign/size of the heading change ahead
        const h1 = Math.atan2(ahead[0] - pos[0], ahead[2] - pos[2]);
        const h2 = Math.atan2(ahead2[0] - ahead[0], ahead2[2] - ahead[2]);
        let dh = h2 - h1;
        while (dh > Math.PI) dh -= 2 * Math.PI;
        while (dh < -Math.PI) dh += 2 * Math.PI;
        const target = cm.target ?? (Math.hypot(...sub(ahead, pos)) < 1e-4 ? add(pos, [0, 0, -1]) : ahead);
        return { pos, target, fov: cm.fov ?? 62, roll: clamp(-dh * (cm.bank ?? 1.5), -0.35, 0.35) };
      }
      case "dollyZoom": {
        const d = lerp(cm.dist[0], cm.dist[1], easeInOutCubic(p));
        const pos = add(cm.target, scale(norm(cm.dir), d));
        const fov = (2 * Math.atan(cm.frameHeight / 2 / d) * 180) / Math.PI;
        return { pos, target: cm.target, fov, roll: 0 };
      }
      case "crane": {
        const e = easeInOutCubic(p);
        return { pos: lerp3(cm.from, cm.to, e), target: lerp3(cm.target[0], cm.target[1], e), fov: cm.fov ? lerp(cm.fov[0], cm.fov[1], e) : 55, roll: 0 };
      }
    }
  }

  /** Final camera for time t, including transitions, beat punches and shake. */
  camera(t: number, smooth = false): CamState {
    const s = this.spanAt(t);
    const c = this.move(s.shot.camera, t, s);
    const prev = this.spans[s.i - 1];
    let yaw = 0;
    let fov = c.fov;
    let pos = c.pos;

    // whip pan: accelerate out of shot A, decelerate into shot B (the cut hides inside the blur)
    if (s.shot.out === "whip" && t > s.t1 - WHIP) yaw += Math.pow((t - (s.t1 - WHIP)) / WHIP, 3) * 1.1;
    if (prev?.shot.out === "whip" && t < s.t0 + WHIP) yaw -= Math.pow(1 - (t - s.t0) / WHIP, 3) * 1.1;
    // fly-through: rush toward the target and narrow the lens into the cut
    if (s.shot.out === "fly" && t > s.t1 - FLY_OUT) {
      const q = Math.pow((t - (s.t1 - FLY_OUT)) / FLY_OUT, 2.2);
      pos = lerp3(c.pos, c.target, 0.8 * q);
      fov -= 14 * q;
    }
    if (prev?.shot.out === "fly" && t < s.t0 + FLY_IN) fov += 10 * Math.pow(1 - (t - s.t0) / FLY_IN, 2);

    let target = c.target;
    if (yaw !== 0) {
      const d = sub(c.target, pos);
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      target = add(pos, [d[0] * cs + d[2] * sn, d[1], -d[0] * sn + d[2] * cs]);
    }

    const fx = this.fx;
    fov += -(smooth ? 0 : 1.4 * fx.beat(t)) - 8 * fx.impact(t) + 3 * fx.build(t);
    const amp = 0.05 * fx.build(t) + 0.3 * fx.impact(t);
    pos = [pos[0] + amp * noise1(t * 40, 1), pos[1] + amp * noise1(t * 43, 2), pos[2] + amp * 0.5 * noise1(t * 37, 3)];
    return { pos, target, fov, roll: c.roll + 0.04 * fx.impact(t) * noise1(t * 30, 4) };
  }

  /** 0..1 full-screen colour fade for fly-through cuts */
  flyFade(t: number) {
    const s = this.spanAt(t);
    const prev = this.spans[s.i - 1];
    if (s.shot.out === "fly" && t > s.t1 - FLY_OUT * 0.6) return Math.pow((t - (s.t1 - FLY_OUT * 0.6)) / (FLY_OUT * 0.6), 2);
    if (prev?.shot.out === "fly" && t < s.t0 + FLY_IN) return Math.pow(1 - (t - s.t0) / FLY_IN, 2);
    return 0;
  }

  /** block-wipe coverage: -1..0 covering (end of A), 0..1 revealing (start of B), null when idle */
  blockWipe(t: number): number | null {
    const s = this.spanAt(t);
    const prev = this.spans[s.i - 1];
    if (s.shot.out === "blocks" && t > s.t1 - BLOCKS) return (t - s.t1) / BLOCKS; // -1 -> 0
    if (prev?.shot.out === "blocks" && t < s.t0 + BLOCKS) return (t - s.t0) / BLOCKS; // 0 -> 1
    return null;
  }

  /** white flash at the start of shots entered with "flash" */
  flash(t: number) {
    const s = this.spanAt(t);
    const prev = this.spans[s.i - 1];
    return prev?.shot.out === "flash" ? Math.exp(-(t - s.t0) * 9) : 0;
  }

  /** light-leak strength: a warm wash on every cut, strongest on the drop */
  leak(t: number) {
    const s = this.spanAt(t);
    const cut = s.i > 0 ? Math.exp(-(t - s.t0) * 7) * 0.5 : 0;
    return Math.max(cut, this.fx.impact(t));
  }

  focus(t: number): { target: V3; bokeh: number } {
    const s = this.spanAt(t);
    const f = s.shot.focus ?? "both";
    let target: V3;
    if (Array.isArray(f)) target = f;
    else {
      const subj = this.subject(t, s, f);
      target = [subj[0], subj[1] + 1.5, subj[2]];
    }
    return { target, bokeh: s.shot.bokeh ?? 2.4 };
  }

  rig(): Rig {
    return {
      cam: (t, smooth) => this.camera(t, smooth),
      focus: (t) => this.focus(t),
      bounds: (t) => {
        const s = this.spanAt(t);
        return [s.t0, s.t1];
      },
      blur: (t) => {
        const s = this.spanAt(t);
        return s.shot.blur ?? (s.shot.camera.kind === "track" ? 0.35 : 1);
      },
      beat: this.fx.beat,
      impact: this.fx.impact,
      build: this.fx.build,
    };
  }
}
