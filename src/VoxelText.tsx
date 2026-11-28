// 3D lyric text built from cubes (5x7 pixel font), placed in the world and turned to face the camera.
import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { V3, cameraAt, clamp, easeOutBack, easeOutCubic, lerp, noise1, range } from "./timeline";
import { useFx } from "./fx";
import { FONT5x7 } from "./font";

export const FONT = FONT5x7;

export type Letter = { ch: string; center: V3; cells: [number, number][]; order: number };

export const layout = (lines: string[], v: number): Letter[] => {
  const letters: Letter[] = [];
  const lineH = 9 * v;
  let order = 0;
  lines.forEach((line, li) => {
    const w = line.length * 6 * v - v;
    const y = ((lines.length - 1) / 2 - li) * lineH;
    [...line].forEach((ch, ci) => {
      const glyph = FONT[ch] ?? FONT[" "];
      const cells: [number, number][] = [];
      glyph.forEach((row, r) => [...row].forEach((bit, c) => bit === "1" && cells.push([(c - 2) * v, (3 - r) * v])));
      letters.push({ ch, center: [-w / 2 + ci * 6 * v + 2.5 * v, y, 0], cells, order: ch === " " ? -1 : order++ });
    });
  });
  return letters;
};

export type TextStyle = { front: string; side: string; glow: number };
export const PINK: TextStyle = { front: "#ffffff", side: "#ff4f9a", glow: 0.55 };
export const GOLD: TextStyle = { front: "#ffe21a", side: "#ff3b3b", glow: 0.28 };

const LetterMesh: React.FC<{ letter: Letter; v: number; mats: THREE.Material[]; geo: THREE.BoxGeometry }> = ({ letter, v, mats, geo }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    letter.cells.forEach(([x, y], i) => {
      m.makeTranslation(x, y, 0);
      ref.current!.setMatrixAt(i, m);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [letter, v]);
  return <instancedMesh ref={ref} args={[geo, mats, letter.cells.length]} castShadow frustumCulled={false} />;
};

export const VoxelText: React.FC<{
  t: number;
  lines: string[];
  v: number;
  pos: V3;
  start: number;
  stagger: number;
  end: number;
  style: TextStyle;
  mode: "pop" | "slam";
  /** camera position for the billboard turn (defaults to the demo camera) */
  camPos?: V3;
}> = ({ t, lines, v, pos, start, stagger, end, style, mode, camPos }) => {
  const fxEnv = useFx();
  const beatEnv = fxEnv.beat;
  const impactEnv = (tt: number) => (tt >= start ? Math.exp(-(tt - start) * 3.5) : 0);
  const letters = useMemo(() => layout(lines, v), [lines, v]);
  const geo = useMemo(() => new THREE.BoxGeometry(v * 0.98, v * 0.98, v * 2.2), [v]);
  const mats = useMemo(() => {
    const side = new THREE.MeshStandardMaterial({ color: style.side, roughness: 0.6, emissive: style.side, emissiveIntensity: style.glow * 0.5 });
    const front = new THREE.MeshStandardMaterial({ color: style.front, roughness: 0.4, emissive: style.front, emissiveIntensity: style.glow });
    return [side, side, side, side, front, side];
  }, [style]);
  const ghostMats = useMemo(
    () => ["#ff2050", "#20e0ff"].map((c) => {
      const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      return [m, m, m, m, m, m];
    }),
    [],
  );

  if (t < start - 0.01 || t > end) return null;

  // Turn (yaw only) to face the camera so the lyric always reads.
  const cam = camPos ?? cameraAt(t).pos;
  const yaw = Math.atan2(cam[0] - pos[0], cam[2] - pos[2]);
  const exit = 1 - easeOutCubic(range(t, end - 0.18, end));
  const glitch = mode === "slam" ? impactEnv(t) : 0;
  ghostMats[0][0].opacity = ghostMats[1][0].opacity = clamp(glitch * 1.4) * 0.8;
  const step = Math.floor(t * 24); // glitch jitter updates in steps, like a datamosh

  return (
    <group position={pos} rotation-y={yaw}>
      {letters.map((L, i) => {
        if (L.order < 0) return null;
        const local = t - (start + L.order * stagger);
        if (local < 0) return null;
        let s: number;
        let z = 0;
        if (mode === "pop") {
          s = easeOutBack(clamp(local / 0.2), 2.4) * (1 + 0.1 * beatEnv(t));
        } else {
          const p = easeOutCubic(clamp(local / 0.14));
          s = lerp(2.8, 1, p) * (1 + 0.12 * beatEnv(t));
          z = lerp(v * 30, 0, p);
        }
        s *= exit;
        const jx = glitch > 0.15 ? noise1(step * 1.3, i) * glitch * v * 6 : 0;
        const wobble = mode === "pop" ? 0.08 * Math.sin(t * 3 + i) : 0;
        const c = L.center;
        return (
          <group key={i} position={[c[0] + jx, c[1], c[2] + z]} scale={s} rotation-z={wobble * 0.3}>
            <LetterMesh letter={L} v={v} mats={mats} geo={geo} />
            {glitch > 0.05 && (
              <>
                <group position={[v * 1.6 * glitch * 2, 0, v * 1.3]}>
                  <LetterMesh letter={L} v={v} mats={ghostMats[0]} geo={geo} />
                </group>
                <group position={[-v * 1.6 * glitch * 2, 0, v * 1.3]}>
                  <LetterMesh letter={L} v={v} mats={ghostMats[1]} geo={geo} />
                </group>
              </>
            )}
          </group>
        );
      })}
    </group>
  );
};
