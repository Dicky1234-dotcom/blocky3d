// Music-driven envelopes shared by everything inside the 3D canvas.
// BlockyTest uses the hand-written demo timeline; the Director provides envelopes from real audio analysis.
import React, { useContext } from "react";
import { beatEnv, buildProg, impactEnv } from "./timeline";

export type FxEnv = {
  /** 1 on every beat, decaying (0 during a build) */
  beat: (t: number) => number;
  /** detected kick drum hits */
  kick: (t: number) => number;
  /** detected snare / clap hits */
  snare: (t: number) => number;
  /** the drop: 1 at the hit, decaying over ~1 s */
  impact: (t: number) => number;
  /** 0 -> 1 across the build before the drop */
  build: (t: number) => number;
  /** time of the drop (s) */
  dropAt: number;
};

export const DEFAULT_FX: FxEnv = {
  beat: beatEnv,
  kick: beatEnv,
  snare: () => 0,
  impact: impactEnv,
  build: buildProg,
  dropAt: 11,
};

export const FxContext = React.createContext<FxEnv>(DEFAULT_FX);
export const useFx = () => useContext(FxContext);
