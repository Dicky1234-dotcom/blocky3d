import React, { useLayoutEffect } from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Character, JUNO, KAI } from "./Character";
import { Particles } from "./Particles";
import { Post, Quality } from "./Post";
import { FOG_COLOR, World } from "./World";
import { GOLD, PINK, VoxelText } from "./VoxelText";
import { FPS, HEIGHT, IMPACT, WIDTH, cameraAt, clamp, impactEnv, leakAt, poseAt } from "./timeline";

export type BlockyProps = { quality?: Quality; noFx?: boolean; debug?: number };

const CameraRig: React.FC<{ t: number }> = ({ t }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    const c = cameraAt(t);
    camera.position.set(...c.pos);
    camera.lookAt(...c.target);
    camera.rotateZ(c.roll);
    camera.fov = c.fov;
    camera.near = 0.1;
    camera.far = 1000;
    camera.updateProjectionMatrix();
  }, [t, camera]);
  return null;
};

const Scene: React.FC<{ t: number; quality: Quality; noFx?: boolean; debug?: number }> = ({ t, quality, noFx, debug }) => (
  <>
    <CameraRig t={t} />
    <fog attach="fog" args={[FOG_COLOR, 38, 150]} />
    <hemisphereLight args={["#a596ff", "#4a2f3a", 1.1]} />
    <ambientLight intensity={0.18} />
    <directionalLight
      position={[-34, 26, 30]}
      intensity={2.6}
      color="#ffb184"
      castShadow
      shadow-mapSize={[2048, 2048]}
      shadow-camera-left={-40}
      shadow-camera-right={40}
      shadow-camera-top={40}
      shadow-camera-bottom={-40}
      shadow-camera-near={1}
      shadow-camera-far={160}
      shadow-bias={-0.0004}
      shadow-normalBias={0.03}
    />
    <World t={t} quality={quality} />
    <Character outfit={KAI} pose={poseAt(t, -1)} seed={100} />
    <Character outfit={JUNO} pose={poseAt(t, 1)} seed={200} />
    <Particles t={t} />

    {/* Lyric 1: pops in letter by letter on 16th notes over the street */}
    <VoxelText t={t} lines={["MEET", "ME"]} v={0.16} pos={[-7.6, 4.3, -1.2]} start={1.5} stagger={0.125} end={2.95} style={PINK} mode="pop" />
    {/* Lyric 2: above the meeting point during the orbit */}
    <VoxelText t={t} lines={["ON THE", "CORNER"]} v={0.075} pos={[0, 3.7, -0.4]} start={7.0} stagger={0.125} end={10.95} style={PINK} mode="pop" />
    {/* Lyric 3: slams in on the impact with an RGB-split glitch */}
    <VoxelText t={t} lines={["TO", "NIGHT!"]} v={0.16} pos={[0, 4.6, -2.2]} start={IMPACT} stagger={0.03} end={15.2} style={GOLD} mode="slam" />

    {!noFx && <Post t={t} quality={quality} debug={debug} />}
  </>
);

/** Film-style light leaks: warm blooms washing in from the edges on cuts and the impact. */
const LightLeaks: React.FC<{ t: number }> = ({ t }) => {
  const v = leakAt(t);
  if (v < 0.01) return null;
  const drift = Math.sin(t * 1.7) * 8;
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        mixBlendMode: "screen",
        opacity: v,
        background: [
          `radial-gradient(ellipse 70% 45% at ${12 + drift}% 18%, rgba(255,150,60,0.95), rgba(255,90,40,0.35) 45%, rgba(0,0,0,0) 75%)`,
          `radial-gradient(ellipse 55% 35% at ${92 - drift}% 88%, rgba(255,70,140,0.75), rgba(0,0,0,0) 70%)`,
        ].join(","),
      }}
    />
  );
};

export const BlockyTest: React.FC<BlockyProps> = ({ quality = "preview", noFx, debug }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const flash = clamp(impactEnv(t) * 1.6 - 0.6) * 0.9;
  return (
    <AbsoluteFill style={{ backgroundColor: "#120c22" }}>
      <ThreeCanvas width={WIDTH} height={HEIGHT} shadows dpr={1} gl={{ antialias: false, stencil: false, powerPreference: "high-performance" }} camera={{ fov: 55, position: [0, 5, 12] }}>
        <Scene t={t} quality={quality} noFx={noFx} debug={debug} />
      </ThreeCanvas>
      <LightLeaks t={t} />
      <AbsoluteFill style={{ backgroundColor: "#ffffff", opacity: flash, pointerEvents: "none" }} />
      <Audio src={staticFile("beat.wav")} />
    </AbsoluteFill>
  );
};
