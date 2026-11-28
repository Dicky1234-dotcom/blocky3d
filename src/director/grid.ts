// Beat grid + onset envelopes from scripts/analyze_audio.py output.
import { FxEnv } from "../fx";

export type Analysis = {
  source: string;
  duration: number;
  bpm: number;
  beats: number[];
  downbeats: number[];
  kicks: number[];
  snares: number[];
  hats: number[];
  drop: number;
  buildStart: number | null;
  loudness10hz: number[];
};

/** index of the last element <= t (binary search), or -1 */
const lastAtOrBefore = (xs: number[], t: number) => {
  let lo = 0, hi = xs.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= t + 1e-6) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
};

export class Grid {
  readonly period: number;
  constructor(readonly a: Analysis) {
    this.period = 60 / a.bpm;
  }

  /** seconds at fractional beat index b (beat 0 = first beat); extrapolates past either end */
  beatTime(b: number): number {
    const B = this.a.beats;
    if (!B.length) return b * this.period;
    if (b <= 0) return B[0] + b * this.period;
    if (b >= B.length - 1) return B[B.length - 1] + (b - (B.length - 1)) * this.period;
    const i = Math.floor(b);
    return B[i] + (B[i + 1] - B[i]) * (b - i);
  }

  /** fractional beat index at time t */
  beatAt(t: number): number {
    const B = this.a.beats;
    const i = lastAtOrBefore(B, t);
    if (i < 0) return (t - B[0]) / this.period;
    if (i >= B.length - 1) return B.length - 1 + (t - B[B.length - 1]) / this.period;
    return i + (t - B[i]) / (B[i + 1] - B[i]);
  }

  /** exponential decay since the most recent onset in `xs` */
  env(xs: number[], t: number, decay: number) {
    const i = lastAtOrBefore(xs, t);
    return i < 0 ? 0 : Math.exp(-(t - xs[i]) * decay);
  }

  inBuild(t: number) {
    const s = this.a.buildStart;
    return s !== null && t >= s && t < this.a.drop;
  }

  loud(t: number) {
    const L = this.a.loudness10hz;
    const i = Math.min(L.length - 1, Math.max(0, Math.round(t * 10)));
    return L[i] ?? 0;
  }

  fx(): FxEnv {
    const { drop, buildStart } = this.a;
    return {
      beat: (t) => (this.inBuild(t) ? 0 : this.env(this.a.beats, t, 10)),
      kick: (t) => this.env(this.a.kicks, t, 9),
      snare: (t) => this.env(this.a.snares, t, 12),
      impact: (t) => (t >= drop ? Math.exp(-(t - drop) * 3.5) : 0),
      build: (t) => (buildStart !== null && this.inBuild(t) ? (t - buildStart) / (drop - buildStart) : 0),
      dropAt: drop,
    };
  }
}
