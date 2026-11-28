// Original blocky humanoid: head / torso / two arms / two legs, each a textured box on a pivot.
// Units: 1 = one block. Total height = 2 blocks. Model faces +z.
import React, { useMemo } from "react";
import * as THREE from "three";
import { FACE_STATES, Outfit, armTextures, faceIndex, headTextures, legTextures, torsoTextures, makeTex } from "./textures";
import { Pose } from "./timeline";

const mats = (texs: THREE.Texture[]) => texs.map((map) => new THREE.MeshStandardMaterial({ map, roughness: 0.85 }));

export const KAI: Outfit = {
  skin: "#d9a37c", hair: "#2b1d16", eyes: "#3b6fd1",
  top: "#e2533f", topAccent: "#f5efe2", pants: "#2f3550", shoes: "#f0f0f0", longHair: false,
};
export const JUNO: Outfit = {
  skin: "#f1c6a3", hair: "#8a55d6", eyes: "#2f8a5a",
  top: "#ffc9dc", topAccent: "#ff5c9a", pants: "#35609c", shoes: "#4a3838", longHair: true,
};

export const Character: React.FC<{ outfit: Outfit; pose: Pose; seed: number }> = ({ outfit, pose, seed }) => {
  const m = useMemo(() => {
    // one material set per facial expression; only the front face differs
    const heads = FACE_STATES.map((fs) => mats(headTextures(outfit, seed, fs)));
    const hair = new THREE.MeshStandardMaterial({
      map: makeTex(8, 10, seed + 90, (ctx, rnd) => {
        for (let y = 0; y < 10; y++) for (let x = 0; x < 8; x++) {
          const k = (x % 3 === 0 ? 0.85 : 1) * (0.9 + rnd() * 0.2);
          const c = new THREE.Color(outfit.hair).multiplyScalar(k);
          ctx.fillStyle = `#${c.getHexString()}`;
          ctx.fillRect(x, y, 1, 1);
        }
      }),
      roughness: 0.8,
    });
    return {
      heads,
      hair,
      torso: mats(torsoTextures(outfit, seed + 10)),
      arm: mats(armTextures(outfit, seed + 20)),
      leg: mats(legTextures(outfit, seed + 30)),
    };
  }, [outfit, seed]);

  const swing = Math.sin(pose.walkPhase) * pose.walkAmp;
  const bob = Math.abs(Math.sin(pose.walkPhase)) * 0.06 * pose.walkAmp;
  const sxz = 1 / Math.sqrt(pose.scaleY);

  return (
    <group position={[pose.pos[0], pose.pos[1] + bob, pose.pos[2]]} rotation-y={pose.rotY} rotation-z={pose.lean ?? 0}>
      <group scale={[sxz, pose.scaleY, sxz]}>
        {/* legs: pivot at the hip */}
        {([0.125, -0.125] as const).map((x, i) => (
          <group key={x} position={[x, 0.75, 0]} rotation-x={(i === 0 ? pose.legL : pose.legR) ?? (i === 0 ? 1 : -1) * swing * 0.8}>
            <mesh position={[0, -0.375, 0]} material={m.leg} castShadow>
              <boxGeometry args={[0.25, 0.75, 0.25]} />
            </mesh>
          </group>
        ))}
        {/* torso */}
        <mesh position={[0, 1.125, 0]} material={m.torso} castShadow>
          <boxGeometry args={[0.5, 0.75, 0.25]} />
        </mesh>
        {/* arms: pivot at the shoulder. Left arm is +x (model faces +z). */}
        <group position={[0.375, 1.375, 0]} rotation={[-swing * 0.7 + pose.armL.x, 0, pose.armL.z]}>
          <mesh position={[0, -0.25, 0]} material={m.arm} castShadow>
            <boxGeometry args={[0.25, 0.75, 0.25]} />
          </mesh>
        </group>
        <group position={[-0.375, 1.375, 0]} rotation={[swing * 0.7 + pose.armR.x, 0, pose.armR.z]}>
          <mesh position={[0, -0.25, 0]} material={m.arm} castShadow>
            <boxGeometry args={[0.25, 0.75, 0.25]} />
          </mesh>
        </group>
        {/* head: pivot at the neck */}
        <group position={[0, 1.5, 0]} rotation-y={pose.headY}>
          <mesh position={[0, 0.25, 0]} material={m.heads[faceIndex(pose.expr, pose.blink)]} castShadow>
            <boxGeometry args={[0.5, 0.5, 0.5]} />
          </mesh>
          {outfit.longHair && (
            // long hair: a plate hanging from the back of the head, pivot at the crown
            <group position={[0, 0.46, -0.27]} rotation-x={0.08 + Math.max(-0.2, pose.hair)}>
              <mesh position={[0, -0.34, -0.02]} material={m.hair} castShadow>
                <boxGeometry args={[0.52, 0.68, 0.08]} />
              </mesh>
            </group>
          )}
        </group>
      </group>
    </group>
  );
};
