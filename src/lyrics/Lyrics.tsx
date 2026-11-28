// Lyric styles that live inside the world. Every letter has its own appearance time (from the beat grid).
//   marquee  lit theatre sign with chasing bulbs (bulbs flash on kicks)
//   wall     letters made of window tiles on a facade that flicker on, letter by letter
//   build    cubes fly in from all around and assemble each letter, explode out at the end
//   bubble   pixel speech bubble that pops in, text types on
//   pop/slam the original VoxelText styles
import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { BLOCK_TEX } from "../textures";
import { V3, clamp, easeOutBack, easeOutCubic, mulberry32, noise1 } from "../timeline";
import { GOLD, Letter, PINK, VoxelText, layout } from "../VoxelText";
import { useFx } from "../fx";

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();

type Cube = { pos: V3; rot?: V3; scale: number | V3 } | null;

/** InstancedMesh whose instance transforms are recomputed every frame. */
const Cubes: React.FC<{
  count: number;
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  get: (i: number) => Cube;
  colors?: (i: number) => THREE.Color | null;
  t: number;
  castShadow?: boolean;
}> = ({ count, geometry, material, get, colors, t, castShadow }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current!;
    for (let i = 0; i < count; i++) {
      const c = get(i);
      if (!c) tmpM.makeScale(0, 0, 0);
      else {
        tmpQ.setFromEuler(tmpE.set(...(c.rot ?? [0, 0, 0])));
        if (typeof c.scale === "number") tmpS.setScalar(c.scale);
        else tmpS.set(...c.scale);
        tmpM.compose(tmpP.set(...c.pos), tmpQ, tmpS);
      }
      m.setMatrixAt(i, tmpM);
      const col = colors?.(i);
      if (col) m.setColorAt(i, col);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  if (count === 0) return null;
  return <instancedMesh ref={ref} args={[geometry, material, count]} castShadow={castShadow} frustumCulled={false} />;
};

/** flatten letters into cells with their letter order */
const cellsOf = (letters: Letter[]) => {
  const out: { pos: V3; order: number }[] = [];
  letters.forEach((L) => {
    if (L.order < 0) return;
    L.cells.forEach(([x, y]) => out.push({ pos: [L.center[0] + x, L.center[1] + y, 0], order: L.order }));
  });
  return out;
};

const textBounds = (lines: string[], v: number) => {
  const w = Math.max(...lines.map((l) => l.length * 6 * v - v));
  const h = lines.length * 9 * v - 2 * v;
  return { w, h };
};

const yawTo = (pos: V3, cam: V3) => Math.atan2(cam[0] - pos[0], cam[2] - pos[2]);

export type LyricProps = {
  t: number;
  lines: string[];
  v: number;
  pos: V3;
  rotY: number;
  /** appearance time of each letter (by order) */
  times: number[];
  end: number;
  beatPos: number;
};

// ------------------------------------------------------------------ marquee
export const Marquee: React.FC<LyricProps> = ({ t, lines, v, pos, rotY, times, end, beatPos }) => {
  const fx = useFx();
  const letters = useMemo(() => layout(lines, v), [lines, v]);
  const cells = useMemo(() => cellsOf(letters), [letters]);
  const { w, h } = textBounds(lines, v);
  const pad = 4 * v;
  const W = w + 2 * pad, H = h + 2 * pad;
  const bulbs = useMemo(() => {
    const pts: V3[] = [];
    const step = 0.34;
    const nx = Math.max(2, Math.round(W / step)), ny = Math.max(2, Math.round(H / step));
    for (let i = 0; i <= nx; i++) { pts.push([-W / 2 + (W * i) / nx, H / 2 - v, 0.16]); }
    for (let j = 1; j <= ny; j++) { pts.push([W / 2 - v, H / 2 - (H * j) / ny, 0.16]); }
    for (let i = nx - 1; i >= 0; i--) { pts.push([-W / 2 + (W * i) / nx, -H / 2 + v, 0.16]); }
    for (let j = ny - 1; j >= 1; j--) { pts.push([-W / 2 + v, H / 2 - (H * j) / ny, 0.16]); }
    return pts;
  }, [W, H, v]);
  const m = useMemo(() => ({
    board: new THREE.MeshStandardMaterial({ color: "#2a0d22", roughness: 0.7 }),
    trim: new THREE.MeshStandardMaterial({ color: "#d8a23a", roughness: 0.35, metalness: 0.6 }),
    bulb: new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }),
    on: new THREE.MeshStandardMaterial({ color: "#fff4d6", emissive: "#ffd58a", emissiveIntensity: 1.6, roughness: 0.4 }),
    off: new THREE.MeshStandardMaterial({ color: "#3b2430", roughness: 0.8 }),
    bulbGeo: new THREE.BoxGeometry(0.13, 0.13, 0.13),
    cellGeo: new THREE.BoxGeometry(v * 0.92, v * 0.92, v * 0.9),
  }), [v]);
  const lit = new THREE.Color(), dim = new THREE.Color(0.22, 0.15, 0.08);
  const kick = fx.kick(t);
  const chase = Math.floor(beatPos * 4);
  return (
    <group position={pos} rotation-y={rotY}>
      <mesh position={[0, 0, -0.12]} material={m.trim} castShadow receiveShadow>
        <boxGeometry args={[W + 0.18, H + 0.18, 0.2]} />
      </mesh>
      <mesh position={[0, 0, -0.02]} material={m.board} receiveShadow>
        <boxGeometry args={[W, H, 0.2]} />
      </mesh>
      <Cubes count={bulbs.length} geometry={m.bulbGeo} material={m.bulb} t={t}
        get={(i) => ({ pos: bulbs[i], scale: 1 })}
        colors={(i) => ((i + chase) % 4 < 2 ? lit.setRGB(2.8 + 2 * kick, 2.1 + 1.5 * kick, 0.9 + kick) : dim)} />
      {/* letters: dark until their time, then light up with a little pop */}
      <Cubes count={cells.length} geometry={m.cellGeo} material={m.off} t={t}
        get={(i) => (t < times[cells[i].order] || t > end ? { pos: [cells[i].pos[0], cells[i].pos[1], 0.12], scale: 1 } : null)} />
      <Cubes count={cells.length} geometry={m.cellGeo} material={m.on} t={t}
        get={(i) => {
          const a = times[cells[i].order];
          if (t < a || t > end) return null;
          const k = 1 + 0.35 * Math.exp(-(t - a) * 14) + 0.06 * fx.beat(t);
          return { pos: [cells[i].pos[0], cells[i].pos[1], 0.14], scale: k };
        }} />
    </group>
  );
};

// ------------------------------------------------------------------ wall (window tiles)
export const WallText: React.FC<LyricProps> = ({ t, lines, v, pos, rotY, times, end }) => {
  const letters = useMemo(() => layout(lines, v), [lines, v]);
  const cells = useMemo(() => cellsOf(letters), [letters]);
  const m = useMemo(() => ({
    on: new THREE.MeshStandardMaterial({ map: BLOCK_TEX.windowLit(3), emissiveMap: BLOCK_TEX.windowLit(3), emissive: "#ffffff", emissiveIntensity: 2.2, roughness: 0.4 }),
    off: new THREE.MeshStandardMaterial({ map: BLOCK_TEX.windowDark(), roughness: 0.3, metalness: 0.2 }),
    geo: new THREE.BoxGeometry(v * 0.94, v * 0.94, 0.06),
    panel: new THREE.MeshStandardMaterial({ color: "#141024", roughness: 0.2, metalness: 0.5 }),
    frame: new THREE.MeshStandardMaterial({ color: "#3a3550", roughness: 0.6 }),
  }), [v]);
  const { w, h } = textBounds(lines, v);
  const isOn = (i: number) => {
    const a = times[cells[i].order];
    if (t < a || t > end) return false;
    if (t > a + 0.16) return true;
    // flicker while the "lights" come on
    return noise1(Math.floor(t * 40) * 1.7, i) > -0.1;
  };
  return (
    <group position={pos} rotation-y={rotY}>
      <mesh position={[0, 0, -0.06]} material={m.frame} receiveShadow><boxGeometry args={[w + 6 * v, h + 6 * v, 0.06]} /></mesh>
      <mesh position={[0, 0, -0.02]} material={m.panel}><boxGeometry args={[w + 4 * v, h + 4 * v, 0.04]} /></mesh>
      <Cubes count={cells.length} geometry={m.geo} material={m.off} t={t} get={(i) => (isOn(i) ? null : { pos: cells[i].pos, scale: 1 })} />
      <Cubes count={cells.length} geometry={m.geo} material={m.on} t={t} get={(i) => (isOn(i) ? { pos: cells[i].pos, scale: 1 } : null)} />
    </group>
  );
};

// ------------------------------------------------------------------ build (fly-in cubes)
export const BlockBuild: React.FC<LyricProps> = ({ t, lines, v, pos, rotY, times, end }) => {
  const fx = useFx();
  const letters = useMemo(() => layout(lines, v), [lines, v]);
  const cells = useMemo(() => cellsOf(letters), [letters]);
  const seeds = useMemo(() => {
    const r = mulberry32(909);
    return cells.map(() => {
      const a = r() * Math.PI * 2, e = (r() - 0.3) * 1.2;
      const d = 2.5 + r() * 3.5;
      return {
        from: [Math.cos(a) * Math.cos(e) * d, Math.sin(e) * d + 1.5, Math.sin(a) * Math.cos(e) * d + 2] as V3,
        spin: [r() * 8 - 4, r() * 8 - 4, r() * 8 - 4] as V3,
        delay: r() * 0.12,
      };
    });
  }, [cells]);
  const mats = useMemo(() => {
    const side = new THREE.MeshStandardMaterial({ color: GOLD.side, roughness: 0.6, emissive: GOLD.side, emissiveIntensity: 0.25 });
    const front = new THREE.MeshStandardMaterial({ color: GOLD.front, roughness: 0.4, emissive: GOLD.front, emissiveIntensity: 0.35 });
    return [side, side, side, side, front, side];
  }, []);
  const geo = useMemo(() => new THREE.BoxGeometry(v * 0.98, v * 0.98, v * 2.2), [v]);
  const DUR = 0.38;
  return (
    <group position={pos} rotation-y={rotY}>
      <Cubes count={cells.length} geometry={geo} material={mats} t={t} castShadow
        get={(i) => {
          const c = cells[i], s = seeds[i];
          const a = times[c.order] + s.delay;
          if (t < a) return null;
          const q = clamp((t - a) / DUR);
          const e = easeOutBack(q, 1.5);
          const p: V3 = [s.from[0] + (c.pos[0] - s.from[0]) * e, s.from[1] + (c.pos[1] - s.from[1]) * e, s.from[2] + (c.pos[2] - s.from[2]) * e];
          const k = 1 - easeOutCubic(q);
          let scale = (0.35 + 0.65 * easeOutCubic(q)) * (1 + 0.1 * fx.beat(t));
          // explode out at the end
          const x = clamp((t - (end - 0.3)) / 0.3);
          if (x > 0) {
            const ex = x * x;
            p[0] += s.from[0] * ex * 0.8; p[1] += (s.from[1] - 1.5) * ex * 0.8; p[2] += s.from[2] * ex * 0.8;
            scale *= 1 - ex;
          }
          if (t > end) return null;
          return { pos: p, rot: [s.spin[0] * k + s.spin[0] * x, s.spin[1] * k, s.spin[2] * k], scale };
        }} />
    </group>
  );
};

// ------------------------------------------------------------------ speech bubble
export const Bubble: React.FC<LyricProps> = ({ t, lines, v, pos, rotY, times, end }) => {
  const letters = useMemo(() => layout(lines, v), [lines, v]);
  const text = useMemo(() => cellsOf(letters), [letters]);
  const shape = useMemo(() => {
    const { w, h } = textBounds(lines, v);
    const nx = Math.ceil(w / v) + 6, ny = Math.ceil(h / v) + 6;
    const fill: V3[] = [], rim: V3[] = [];
    const x0 = -((nx - 1) * v) / 2, y0 = -((ny - 1) * v) / 2;
    const inside = (i: number, j: number) => {
      if (i < 0 || j < 0 || i >= nx || j >= ny) return false;
      const cx = Math.min(i, nx - 1 - i), cy = Math.min(j, ny - 1 - j);
      return !(cx + cy < 2); // cut the corners for a rounded look
    };
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      if (!inside(i, j)) continue;
      const edge = !inside(i - 1, j) || !inside(i + 1, j) || !inside(i, j - 1) || !inside(i, j + 1);
      (edge ? rim : fill).push([x0 + i * v, y0 + j * v, 0]);
    }
    // tail: steps down-left from the bottom edge
    const tx = Math.floor(nx * 0.3);
    for (let k = 1; k <= 4; k++) {
      rim.push([x0 + (tx - k) * v, y0 - k * v, 0]);
      if (k < 4) { fill.push([x0 + (tx - k + 1) * v, y0 - k * v, 0]); rim.push([x0 + (tx - k + 2) * v, y0 - k * v, 0]); }
    }
    return { fill, rim };
  }, [lines, v]);
  const m = useMemo(() => ({
    fill: new THREE.MeshStandardMaterial({ color: "#fffaf2", emissive: "#fff2e6", emissiveIntensity: 0.25, roughness: 0.6 }),
    rim: new THREE.MeshStandardMaterial({ color: "#2b2140", roughness: 0.6 }),
    ink: new THREE.MeshStandardMaterial({ color: "#3a1f5c", emissive: "#3a1f5c", emissiveIntensity: 0.1, roughness: 0.5 }),
    geo: new THREE.BoxGeometry(v, v, v * 1.2),
  }), [v]);
  const start = times[0] - 0.12;
  if (t < start || t > end) return null;
  const q = clamp((t - start) / 0.28);
  const s = easeOutBack(q, 2.6) * (1 - clamp((t - (end - 0.15)) / 0.15));
  const wobble = 0.14 * Math.sin((t - start) * 18) * Math.exp(-(t - start) * 5);
  return (
    <group position={pos} rotation-y={rotY}>
      <group scale={s} rotation-z={wobble}>
        <Cubes count={shape.fill.length} geometry={m.geo} material={m.fill} t={t} get={(i) => ({ pos: shape.fill[i], scale: 1 })} />
        <Cubes count={shape.rim.length} geometry={m.geo} material={m.rim} t={t} get={(i) => ({ pos: shape.rim[i], scale: 1 })} />
        <Cubes count={text.length} geometry={m.geo} material={m.ink} t={t}
          get={(i) => {
            const a = times[text[i].order];
            if (t < a) return null;
            const k = 1 + 0.5 * Math.exp(-(t - a) * 16);
            return { pos: [text[i].pos[0], text[i].pos[1], v * 0.9], scale: k };
          }} />
      </group>
    </group>
  );
};

// ------------------------------------------------------------------ dispatcher
export const LyricView: React.FC<LyricProps & { style: string; camPos: V3; billboard: boolean }> = (p) => {
  const rotY = p.billboard ? yawTo(p.pos, p.camPos) : p.rotY;
  const props = { ...p, rotY };
  switch (p.style) {
    case "marquee": return <Marquee {...props} />;
    case "wall": return <WallText {...props} />;
    case "build": return <BlockBuild {...props} />;
    case "bubble": return <Bubble {...props} />;
    case "slam":
    case "pop": {
      const stagger = p.times.length > 1 ? p.times[1] - p.times[0] : 0;
      return <VoxelText t={p.t} lines={p.lines} v={p.v} pos={p.pos} start={p.times[0]} stagger={stagger} end={p.end}
        style={p.style === "slam" ? GOLD : PINK} mode={p.style} camPos={p.camPos} />;
    }
    default: return null;
  }
};
