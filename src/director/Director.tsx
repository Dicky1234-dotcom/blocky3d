// Renders any storyboard: picks the shot for each frame, builds the set, poses the characters, places the
// lyric with per-letter beat timing, and draws the screen-space transitions on top.
import React, { useLayoutEffect, useMemo } from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Character, JUNO, KAI } from "../Character";
import { Confetti, Hearts, Petals, Sparks } from "../Particles";
import { Post, Quality } from "../Post";
import { FxContext } from "../fx";
import { LyricView } from "../lyrics/Lyrics";
import { SetView } from "../sets/Sets";
import { HEIGHT, WIDTH, clamp } from "../timeline";
import { Grid } from "./grid";
import { Plan } from "./plan";
import { STORYBOARDS } from "../storyboards";

export type DirectorProps = { storyboard: string; quality?: Quality };

const CameraRig: React.FC<{ plan: Plan; t: number }> = ({ plan, t }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    const c = plan.camera(t);
    camera.position.set(...c.pos);
    camera.lookAt(...c.target);
    camera.rotateZ(c.roll);
    camera.fov = c.fov;
    camera.near = 0.1;
    camera.far = 1000;
    camera.updateProjectionMatrix();
  }, [t, camera, plan]);
  return null;
};

const Scene: React.FC<{ plan: Plan; t: number; quality: Quality }> = ({ plan, t, quality }) => {
  const span = plan.spanAt(t);
  const shot = span.shot;
  const { sceneT, tau } = plan.local(t, span);
  const { kai, juno } = plan.poses(t, span);
  const cam = plan.camera(t);
  const grid = plan.grid;

  let lyric: React.ReactNode = null;
  if (shot.lyric) {
    const L = shot.lyric;
    const per = L.per ?? 0.25;
    const startB = span.b0 + (L.startBeat ?? 0.5);
    const n = L.lines.join("").replace(/ /g, "").length;
    const times = Array.from({ length: n }, (_, k) => grid.beatTime(startB + k * per));
    const end = span.t1 - (L.outBeats ? L.outBeats * grid.period : 0) + (L.outBeats ? 0 : 0.05);
    const billboard = L.rotY === "billboard" || (L.rotY === undefined && (L.style === "bubble" || L.style === "pop" || L.style === "slam" || L.style === "build"));
    lyric = (
      <LyricView t={sceneT} lines={L.lines} v={L.size ?? 0.16} pos={L.pos} rotY={typeof L.rotY === "number" ? L.rotY : 0}
        times={times} end={end} beatPos={grid.beatAt(t)} style={L.style} camPos={cam.pos} billboard={billboard} />
    );
  }

  const mid: [number, number, number] = kai && juno ? [(kai.pos[0] + juno.pos[0]) / 2, Math.min(kai.pos[1], juno.pos[1]), (kai.pos[2] + juno.pos[2]) / 2] : [0, 0, 0];
  const dropInShot = plan.fx.dropAt >= span.t0 - 0.01 && plan.fx.dropAt < span.t1;

  return (
    <>
      <CameraRig plan={plan} t={t} />
      {/* key forces a clean remount when the set changes */}
      <group key={`${span.i}-${shot.set}`}>
        <SetView set={shot.set} t={sceneT} tau={tau} quality={quality} />
      </group>
      {kai && <Character outfit={KAI} pose={kai} seed={100} />}
      {juno && <Character outfit={JUNO} pose={juno} seed={200} />}
      {lyric}
      {shot.petals && <Petals t={sceneT} />}
      {shot.hearts && <Hearts t={sceneT} start={grid.beatTime(span.b0 + shot.hearts.atBeat)} origin={shot.hearts.origin} />}
      {shot.confettiAtDrop && dropInShot && (
        <>
          <Confetti t={sceneT} at={plan.fx.dropAt} origin={mid} />
          <Sparks t={sceneT} at={plan.fx.dropAt} origin={mid} />
        </>
      )}
      <Post t={t} quality={quality} rig={plan.rig()} />
    </>
  );
};

/** Screen-space block wipe: a grid of coloured squares covers the frame on a diagonal, then reveals the next shot. */
const BlockWipe: React.FC<{ c: number }> = ({ c }) => {
  const cols = 9, rows = 16;
  const size = WIDTH / cols;
  const colors = ["#ff4f9a", "#7b5cff", "#ffd23f", "#2fd3d8", "#ff7a45"];
  const cells: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const d = (k + r) / (cols + rows - 2); // diagonal order 0..1
    const s = c < 0 ? clamp((c + 1 - d * 0.6) / 0.4) : 1 - clamp((c - d * 0.6) / 0.4);
    if (s <= 0) continue;
    cells.push(
      <div key={`${r}-${k}`} style={{
        position: "absolute", left: k * size, top: r * size * (HEIGHT / WIDTH) * (cols / rows),
        width: size, height: HEIGHT / rows, transform: `scale(${s * 1.02})`,
        backgroundColor: colors[(k * 7 + r * 3) % colors.length],
      }} />,
    );
  }
  return <AbsoluteFill style={{ pointerEvents: "none" }}>{cells}</AbsoluteFill>;
};

const LightLeak: React.FC<{ v: number; t: number }> = ({ v, t }) => {
  if (v < 0.01) return null;
  const drift = Math.sin(t * 1.7) * 8;
  return (
    <AbsoluteFill style={{
      pointerEvents: "none", mixBlendMode: "screen", opacity: v,
      background: [
        `radial-gradient(ellipse 70% 45% at ${12 + drift}% 18%, rgba(255,150,60,0.95), rgba(255,90,40,0.35) 45%, rgba(0,0,0,0) 75%)`,
        `radial-gradient(ellipse 55% 35% at ${92 - drift}% 88%, rgba(255,70,140,0.75), rgba(0,0,0,0) 70%)`,
      ].join(","),
    }} />
  );
};

export const Director: React.FC<DirectorProps> = ({ storyboard, quality = "preview" }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const sb = STORYBOARDS[storyboard];
  const plan = useMemo(() => new Plan(sb, new Grid(sb.analysis), durationInFrames / fps), [sb, durationInFrames, fps]);
  const t = frame / fps;
  const wipe = plan.blockWipe(t);
  const flash = Math.max(plan.flash(t), clamp(plan.fx.impact(t) * 1.6 - 0.6) * 0.9);
  return (
    <AbsoluteFill style={{ backgroundColor: "#120c22" }}>
      <ThreeCanvas width={WIDTH} height={HEIGHT} shadows dpr={1} gl={{ antialias: false, stencil: false, powerPreference: "high-performance" }} camera={{ fov: 55, position: [0, 5, 12] }}>
        <FxContext.Provider value={plan.fx}>
          <Scene plan={plan} t={t} quality={quality} />
        </FxContext.Provider>
      </ThreeCanvas>
      <LightLeak v={plan.leak(t)} t={t} />
      <AbsoluteFill style={{ backgroundColor: "#fff1e6", opacity: plan.flyFade(t), pointerEvents: "none" }} />
      {wipe !== null && <BlockWipe c={wipe} />}
      <AbsoluteFill style={{ backgroundColor: "#ffffff", opacity: flash, pointerEvents: "none" }} />
      <Audio src={staticFile(sb.audio)} />
    </AbsoluteFill>
  );
};

export const directorDuration = (storyboard: string, fps: number) =>
  Math.round(STORYBOARDS[storyboard].analysis.duration * fps);
