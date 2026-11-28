// Deterministic particle systems: every particle's state is a closed-form function of t.
import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { heartTex } from "./textures";
import { IMPACT, V3, cameraAt, clamp, easeOutCubic, mulberry32, poseAt, range, sinceLanding } from "./timeline";

const BOX = new THREE.BoxGeometry(1, 1, 1);
const PLANE = new THREE.PlaneGeometry(1, 1);
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();

type Inst = { pos: V3; rot: V3; scale: number | V3 };

/** InstancedMesh whose instances are recomputed every frame from `compute`. */
const Dynamic: React.FC<{
  count: number;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  t: number;
  compute: (i: number, t: number) => Inst | null;
  colors?: string[];
}> = ({ count, geometry, material, t, compute, colors }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!colors || !ref.current) return;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) ref.current.setColorAt(i, c.set(colors[i % colors.length]));
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  }, [colors, count]);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    for (let i = 0; i < count; i++) {
      const s = compute(i, t);
      if (!s) {
        tmpM.makeScale(0, 0, 0);
      } else {
        tmpQ.setFromEuler(tmpE.set(...s.rot));
        if (typeof s.scale === "number") tmpS.setScalar(s.scale);
        else tmpS.set(...s.scale);
        tmpM.compose(tmpP.set(...s.pos), tmpQ, tmpS);
      }
      mesh.setMatrixAt(i, tmpM);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geometry, material, count]} frustumCulled={false} />;
};

// ------------------------------------------------------------------ cherry petals
const PETALS = 220;
export const Petals: React.FC<{ t: number; color?: string; count?: number }> = ({ t, color = "#ffb3cf", count = PETALS }) => {
  const seeds = useMemo(() => {
    const r = mulberry32(31);
    return Array.from({ length: PETALS }, () => ({
      x: r() * 44 - 22, z: r() * 14 - 4, phase: r(), speed: 0.35 + r() * 0.3, spin: 1 + r() * 3, wob: r() * 6,
    }));
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 0.3, side: THREE.DoubleSide, roughness: 0.6,
  }), [color]);
  const compute = (i: number, tt: number): Inst => {
    const s = seeds[i];
    const H = 7.5;
    const fall = (s.phase + tt * s.speed / H) % 1;
    const y = H * (1 - fall);
    const drift = tt * 0.7; // breeze toward +x
    const x = ((s.x + drift + 22) % 44) - 22 + 0.35 * Math.sin(tt * 1.3 + s.wob);
    const z = s.z + 0.3 * Math.cos(tt * 1.1 + s.wob);
    return { pos: [x, y, z], rot: [tt * s.spin, tt * s.spin * 0.7, s.wob], scale: [0.13, 0.09, 1] };
  };
  return <Dynamic count={count} geometry={PLANE} material={mat} t={t} compute={compute} />;
};

// ------------------------------------------------------------------ impact confetti + sparks
const CONFETTI = 160;
const CONFETTI_COLORS = ["#ff4f9a", "#ffe14a", "#2fe0e8", "#ffffff", "#9b6bff"];
export const Confetti: React.FC<{ t: number; at?: number; origin?: V3; spread?: number }> = ({ t, at = IMPACT, origin = [0, 0, 0], spread = 2.7 }) => {
  const seeds = useMemo(() => {
    const r = mulberry32(55);
    return Array.from({ length: CONFETTI }, () => {
      const side = r() < 0.5 ? -1 : 1;
      return {
        side,
        v: [-side * (0.4 + r() * 2.2), 7 + r() * 6, (r() - 0.5) * 2.4] as V3,
        spin: r() * 12,
        size: 0.08 + r() * 0.07,
      };
    });
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.5, roughness: 0.4 }), []);
  const compute = (i: number, tt: number): Inst | null => {
    const tau = tt - at;
    if (tau < 0 || tau > 3.2) return null;
    const s = seeds[i];
    const drag = (1 - Math.exp(-2.2 * tau)) / 2.2; // integrated velocity with air drag
    const g = -4.5 * tau * tau * 0.5;
    const pos: V3 = [origin[0] + s.side * spread + s.v[0] * drag, origin[1] + 0.4 + s.v[1] * drag + g, origin[2] - 0.6 + s.v[2] * drag];
    if (pos[1] < origin[1] + 0.05) pos[1] = origin[1] + 0.05;
    if (pos[1] < 0.05) pos[1] = 0.05;
    const fade = 1 - range(tau, 2.4, 3.2);
    return { pos, rot: [tau * s.spin, tau * s.spin * 0.6, 0], scale: [s.size * fade, s.size * 0.25 * fade, s.size * fade] };
  };
  return <Dynamic count={CONFETTI} geometry={BOX} material={mat} t={t} compute={compute} colors={CONFETTI_COLORS} />;
};

const SPARKS = 70;
export const Sparks: React.FC<{ t: number; at?: number; origin?: V3 }> = ({ t, at = IMPACT, origin = [0, 0, 0] }) => {
  const seeds = useMemo(() => {
    const r = mulberry32(77);
    return Array.from({ length: SPARKS }, () => {
      const a = r() * Math.PI * 2, e = r() * 1.2;
      return { dir: [Math.cos(a) * Math.cos(e), Math.sin(e) + 0.2, Math.sin(a) * Math.cos(e)] as V3, sp: 6 + r() * 8 };
    });
  }, []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.6, 1.1), toneMapped: false }), []);
  const compute = (i: number, tt: number): Inst | null => {
    const tau = tt - at;
    if (tau < 0 || tau > 0.7) return null;
    const s = seeds[i];
    const d = s.sp * (1 - Math.exp(-5 * tau)) / 5;
    const pos: V3 = [origin[0] + s.dir[0] * d, origin[1] + 2.2 + s.dir[1] * d - 2 * tau * tau, origin[2] + s.dir[2] * d];
    // stretch along the direction of travel
    const yaw = Math.atan2(s.dir[0], s.dir[2]);
    const pitch = -Math.asin(clamp(s.dir[1], -1, 1));
    const k = 1 - tau / 0.7;
    return { pos, rot: [pitch, yaw, 0], scale: [0.05 * k, 0.05 * k, 0.5 * k] };
  };
  return <Dynamic count={SPARKS} geometry={BOX} material={mat} t={t} compute={compute} />;
};

// ------------------------------------------------------------------ landing dust
const DUST_PER = 10;
const Dust: React.FC<{ t: number }> = ({ t }) => {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#c9b8c8", transparent: true, opacity: 0.8, roughness: 1 }), []);
  const since = sinceLanding(t);
  const compute = (i: number, tt: number): Inst | null => {
    if (since < 0 || since > 0.42) return null;
    const side = i < DUST_PER ? -1 : 1;
    const k = i % DUST_PER;
    const foot = poseAt(tt - since, side).pos;
    const a = (k / DUST_PER) * Math.PI * 2 + side;
    const r = 0.25 + 1.3 * easeOutCubic(since / 0.42);
    const sz = 0.13 * (1 - since / 0.42);
    return { pos: [foot[0] + Math.cos(a) * r, 0.08 + since * 0.5, Math.sin(a) * r * 0.7], rot: [a, a, 0], scale: sz };
  };
  return <Dynamic count={DUST_PER * 2} geometry={BOX} material={mat} t={t} compute={compute} />;
};

// ------------------------------------------------------------------ hearts after the wave
const HEARTS = 5;
export const Hearts: React.FC<{ t: number; start?: number; origin?: V3 }> = ({ t, start: s0 = 8.35, origin = [0, 0, 0] }) => {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({
    map: heartTex(), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, color: new THREE.Color(1.6, 1.4, 1.5), toneMapped: false,
  }), []);
  const cam = cameraAt(t).pos;
  const compute = (i: number, tt: number): Inst | null => {
    const start = s0 + i * 0.15;
    const tau = tt - start;
    if (tau < 0 || tau > 1.1) return null;
    const x = (i % 2 ? 0.35 : -0.35) + 0.25 * Math.sin(tau * 4 + i);
    const y = 2.25 + tau * 0.65;
    const pop = easeOutCubic(clamp(tau / 0.2)) * (1 - range(tau, 0.75, 1.1));
    const yaw = Math.atan2(cam[0] - x, cam[2] - 0.2);
    return { pos: [origin[0] + x, origin[1] + y, origin[2] + 0.2], rot: [0, yaw, 0.2 * Math.sin(tau * 5 + i)], scale: [0.3 * pop, 0.27 * pop, 1] };
  };
  return <Dynamic count={HEARTS} geometry={PLANE} material={mat} t={t} compute={compute} />;
};

export const Particles: React.FC<{ t: number }> = ({ t }) => (
  <>
    <Petals t={t} />
    <Hearts t={t} />
    <Confetti t={t} />
    <Sparks t={t} />
    <Dust t={t} />
  </>
);
