// Storyboard format: an edit is a list of shots measured in beats. The director turns it into a video.
import { V3 } from "../timeline";
import { Analysis } from "./grid";

export type SetId = "street" | "theater" | "pier";

/** Camera moves. Positions are in the set's world coordinates. Progress runs 0 -> 1 across the shot. */
export type CameraMove =
  | { kind: "push"; from: V3; to: V3; target: V3 | [V3, V3]; fov?: [number, number] }
  | { kind: "orbit"; center: V3; radius: [number, number]; height: [number, number]; angle: [number, number]; fov?: number }
  | { kind: "track"; subject: "kai" | "juno" | "both"; offset: [V3, V3]; look?: V3; fov?: number }
  | { kind: "fpv"; path: V3[]; lookAhead?: number; fov?: number; bank?: number; target?: V3 }
  | { kind: "dollyZoom"; target: V3; dir: V3; dist: [number, number]; frameHeight: number }
  | { kind: "crane"; from: V3; to: V3; target: [V3, V3]; fov?: [number, number] };

/** What a character does during a shot. `face` is the yaw in radians (0 = toward +z). */
export type Action =
  | { kind: "idle"; at: V3; face?: number }
  | { kind: "walk"; from: V3; to: V3; easeOut?: boolean }
  | { kind: "wave"; at: V3; face?: number; delayBeats?: number }
  | { kind: "cheer"; at: V3; face?: number }
  | { kind: "sit"; at: V3; face?: number }
  | { kind: "hold"; at: V3; face: number; hand: "left" | "right" }
  | { kind: "dance"; at: V3; face?: number; seed?: number };

export type LyricStyle = "marquee" | "wall" | "build" | "bubble" | "pop" | "slam";

export type Lyric = {
  lines: string[];
  style: LyricStyle;
  pos: V3;
  /** fixed yaw in radians, or "billboard" to face the camera (default depends on style) */
  rotY?: number | "billboard";
  /** voxel size in world units */
  size?: number;
  /** first letter appears this many beats into the shot */
  startBeat?: number;
  /** beats between letters (default 1/4) */
  per?: number;
  /** letters vanish this many beats before the shot ends (default 0 = stay to the cut) */
  outBeats?: number;
};

export type Transition = "cut" | "whip" | "fly" | "blocks" | "flash";

export type Shot = {
  set: SetId;
  beats: number;
  camera: CameraMove;
  kai?: Action;
  juno?: Action;
  lyric?: Lyric;
  /** how this shot hands over to the next one */
  out?: Transition;
  /** speed ramp: slow time to `speed` for `beats` beats starting `atBeat` beats into the shot */
  ramp?: { atBeat: number; beats: number; speed: number };
  /** depth-of-field target (default: between the characters) and blur amount */
  focus?: V3 | "kai" | "juno" | "both";
  bokeh?: number;
  /** extras */
  confettiAtDrop?: boolean;
  hearts?: { atBeat: number; origin: V3 };
  petals?: boolean;
  /** camera-blur strength (default 1; use ~0.35 for tracking shots) */
  blur?: number;
};

export type Storyboard = {
  id: string;
  analysis: Analysis;
  /** soundtrack in public/ */
  audio: string;
  /** beat index where the first shot starts (default 0) */
  startBeat?: number;
  shots: Shot[];
};
