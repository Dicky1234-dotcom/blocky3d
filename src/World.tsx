// The block city: procedurally generated (seeded), drawn as one InstancedMesh per block type.
import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { BLOCK_TEX, acTex, awningTex, glowTex, makeTex, puddleMaskTex, signTex } from "./textures";
import { V3, mulberry32, noise1, range } from "./timeline";
import { useFx } from "./fx";

const BOX = new THREE.BoxGeometry(1, 1, 1);
const LAMP_X = [-22, -14, -6, 6, 14, 22];
const LIT_LAMPS = new Set([-14, -6, 6, 14]);

const std = (map: THREE.Texture, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0, ...extra });
const glow = (map: THREE.Texture, intensity: number) =>
  new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: new THREE.Color("#ffffff"), emissiveIntensity: intensity, roughness: 0.5 });
const six = (side: THREE.Material, top = side, bottom = side) => [side, side, top, bottom, side, side];

type BlockType =
  | "brickRed" | "brickTan" | "planks" | "planksDark" | "stoneBrick" | "slate"
  | "concreteA" | "concreteB" | "concreteC" | "winLit" | "winDark" | "door"
  | "log" | "leaves" | "cherry";

const useBlockMaterials = () =>
  useMemo(() => {
    const log = std(BLOCK_TEX.logSide());
    const logTop = std(BLOCK_TEX.logTop());
    const m: Record<BlockType, THREE.Material[]> = {
      brickRed: six(std(BLOCK_TEX.brick("#a8483c"))),
      brickTan: six(std(BLOCK_TEX.brick("#c98f5a"))),
      planks: six(std(BLOCK_TEX.planks("#b58852"))),
      planksDark: six(std(BLOCK_TEX.planks("#6e4b33"))),
      stoneBrick: six(std(BLOCK_TEX.stoneBrick())),
      slate: six(std(BLOCK_TEX.slate())),
      concreteA: six(std(BLOCK_TEX.concrete("#e8e1d6", 1))),
      concreteB: six(std(BLOCK_TEX.concrete("#9fb4d6", 2))),
      concreteC: six(std(BLOCK_TEX.concrete("#d9a48f", 3))),
      winLit: six(glow(BLOCK_TEX.windowLit(), 1.6)),
      winDark: six(std(BLOCK_TEX.windowDark(), { roughness: 0.25, metalness: 0.2 })),
      door: six(std(BLOCK_TEX.door())),
      log: six(log, logTop, logTop),
      leaves: six(std(BLOCK_TEX.leaves("#3f8f4a"))),
      cherry: six(std(BLOCK_TEX.leaves("#f29ac0"))),
    };
    return m;
  }, []);

// ------------------------------------------------------------------ generation

type Cells = Map<string, { p: V3; type: BlockType }>;

export type Decor = {
  awnings: { pos: V3; rotY: number; style: number }[];
  signs: { pos: V3; rotY: number; style: number }[];
  boxes: { pos: V3; rotY: number }[];
  flowers: { pos: V3; color: number }[];
  acs: V3[];
  antennas: { pos: V3; h: number }[];
};

const TRIM: Partial<Record<BlockType, BlockType>> = {
  brickRed: "stoneBrick", brickTan: "stoneBrick", planks: "log", stoneBrick: "brickTan",
};

const generateCity = () => {
  const rnd = mulberry32(2026);
  const rd = mulberry32(777); // decor RNG: keeps the original building layout identical
  const cells: Cells = new Map();
  const decor: Decor = { awnings: [], signs: [], boxes: [], flowers: [], acs: [], antennas: [] };
  const put = (x: number, y: number, z: number, type: BlockType) => cells.set(`${x},${y},${z}`, { p: [x, y, z], type });

  /** facing +1: front face at z = zFront, building extends toward -z. facing -1: extends toward +z. */
  const building = (x0: number, zFront: number, w: number, d: number, h: number, wall: BlockType, roof: BlockType, facing: 1 | -1, lit: number) => {
    const zs = Array.from({ length: d }, (_, i) => zFront - facing * i);
    const plane = facing === 1 ? zFront + 1 : zFront; // outer face of the front wall
    const out = (dz: number) => plane + facing * dz;
    const rotY = facing === 1 ? 0 : Math.PI;
    const xDoor = x0 + Math.floor(w / 2);
    for (let y = 0; y < h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        for (const z of zs) {
          const front = z === zFront;
          const back = z === zs[zs.length - 1];
          const side = x === x0 || x === x0 + w - 1;
          if (!front && !back && !side) continue; // hollow shell
          let type: BlockType = wall;
          const corner = side && (front || back);
          if (corner && TRIM[wall]) type = TRIM[wall]!;
          if (front && !corner) {
            if (y <= 1 && x === xDoor) type = "door";
            else if (y >= 1 && y % 3 !== 0 && (x - x0) % 2 === 1) {
              type = rnd() < lit ? "winLit" : "winDark";
              if ((y === 4 || y === 7) && h < 16 && rd() < 0.45) {
                decor.boxes.push({ pos: [x + 0.5, y + 0.08, out(0.16)], rotY });
                for (let i = 0; i < 3; i++) decor.flowers.push({ pos: [x + 0.22 + 0.28 * i, y + 0.3, out(0.16)], color: Math.floor(rd() * 4) });
              }
            }
          } else if (side && !corner && y % 3 === 1 && Math.abs(z - zFront) % 2 === 1) {
            type = rnd() < lit * 0.7 ? "winLit" : "winDark";
          }
          put(x, y, z, type);
        }
      }
    }
    for (let x = x0; x < x0 + w; x++) for (const z of zs) put(x, h, z, roof);
    // parapet trim
    for (let x = x0; x < x0 + w; x++) { put(x, h + 1, zs[0], roof); put(x, h + 1, zs[zs.length - 1], roof); }

    // street-level dressing for low buildings: awning over the door + a neon sign above it
    if (h < 16) {
      const xc = xDoor + 0.5;
      const nearLamp = facing === 1 && LAMP_X.some((lx) => Math.abs(lx - xc) < 2.4);
      if (!nearLamp && rd() < 0.8) decor.awnings.push({ pos: [xc, 2.42, plane], rotY, style: Math.floor(rd() * 3) });
      if (rd() < 0.65) decor.signs.push({ pos: [xc, 3.5, out(0.06)], rotY, style: Math.floor(rd() * 4) });
    }
    // rooftop clutter
    const zIn = zs.slice(1, -1);
    if ((roof === "slate" || roof === "planksDark") && zIn.length && rd() < 0.75) {
      const cx = x0 + 1 + Math.floor(rd() * Math.max(1, w - 2));
      const cz = zIn[Math.floor(rd() * zIn.length)];
      put(cx, h + 1, cz, "brickRed");
      put(cx, h + 2, cz, "brickRed");
    }
    if (roof === "stoneBrick" && zIn.length) {
      const n = 1 + Math.floor(rd() * 2);
      for (let i = 0; i < n; i++) decor.acs.push([x0 + 1.5 + rd() * (w - 3), h + 1.4, zIn[Math.floor(rd() * zIn.length)] + 0.5]);
      if (h >= 24) decor.antennas.push({ pos: [x0 + w / 2, h + 1, zIn[0] + 0.5], h: 3 + rd() * 3 });
    }
  };

  const tree = (x: number, z: number, h: number, leaf: BlockType) => {
    for (let y = 0; y < h; y++) put(x, y, z, "log");
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++)
        for (let dz = -2; dz <= 2; dz++) {
          if (dx === 0 && dz === 0 && dy < 1) continue;
          const r = dx * dx + dz * dz + dy * dy * 1.4;
          if (r <= 4.2 + rnd() * 2.2) put(x + dx, h - 1 + dy, z + dz, leaf);
        }
  };

  // Row 1: houses and shops lining the far side of the street (front faces at z = -4)
  const walls: BlockType[] = ["brickRed", "brickTan", "planks", "stoneBrick", "brickRed", "planks"];
  for (let x = -46; x < 46; ) {
    const w = 5 + Math.floor(rnd() * 4);
    const d = 5 + Math.floor(rnd() * 3);
    const h = 6 + Math.floor(rnd() * 9);
    const wall = walls[Math.floor(rnd() * walls.length)];
    building(x, -4, w, d, h, wall, rnd() < 0.6 ? "slate" : "planksDark", 1, 0.55);
    x += w + (rnd() < 0.35 ? 2 : 1);
  }
  // Row 2: taller concrete towers for the skyline
  const conc: BlockType[] = ["concreteA", "concreteB", "concreteC"];
  for (let x = -54; x < 54; ) {
    const w = 6 + Math.floor(rnd() * 5);
    const h = 16 + Math.floor(rnd() * 16);
    building(x, -15, w, 6, h, conc[Math.floor(rnd() * 3)], "stoneBrick", 1, 0.4);
    x += w + 2 + Math.floor(rnd() * 3);
  }
  // Near side: a few small houses at the ends of the street, facing it
  building(-34, 5, 7, 6, 6, "planks", "slate", -1, 0.6);
  building(-25, 6, 6, 5, 5, "brickTan", "planksDark", -1, 0.6);
  building(21, 6, 6, 5, 5, "brickRed", "slate", -1, 0.6);
  building(29, 5, 7, 6, 7, "planks", "planksDark", -1, 0.6);

  // Trees: cherry blossoms near the meeting point, green further out
  ([
    [-19, 13, 5, "leaves"], [-8, 12, 5, "cherry"], [-3, 13, 6, "cherry"], [5, 9, 5, "cherry"],
    [11, 12, 5, "leaves"], [16, 8, 4, "leaves"], [0, 19, 6, "leaves"], [-12, 17, 5, "cherry"],
    [13, 18, 6, "cherry"],
  ] as [number, number, number, BlockType][]).forEach(([x, z, h, l]) => tree(x, z, h, l));

  const byType = new Map<BlockType, V3[]>();
  cells.forEach(({ p, type }) => {
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type)!.push(p);
  });
  return { byType, decor };
};

const Blocks: React.FC<{ cells: V3[]; mats: THREE.Material[] }> = ({ cells, mats }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    cells.forEach((c, i) => {
      m.makeTranslation(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5);
      ref.current!.setMatrixAt(i, m);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [cells]);
  return <instancedMesh ref={ref} args={[BOX, mats, cells.length]} castShadow receiveShadow frustumCulled={false} />;
};

// ------------------------------------------------------------------ ground

const tiled = (tex: THREE.Texture, rx: number, ry: number) => {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
};

const Ground: React.FC = () => {
  const mats = useMemo(() => {
    const grass = BLOCK_TEX.grass();
    const cobble = BLOCK_TEX.cobble();
    const sb = BLOCK_TEX.stoneBrick();
    return {
      grass: std(tiled(grass, 220, 220)),
      street: std(tiled(cobble, 140, 4)),
      walk: std(tiled(sb, 140, 1)),
      walkSide: std(tiled(sb, 140, 0.125)),
    };
  }, []);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow material={mats.grass}>
        <planeGeometry args={[220, 220]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, 0]} receiveShadow material={mats.street}>
        <planeGeometry args={[140, 4]} />
      </mesh>
      {[-2.5, 2.5].map((z) => (
        <mesh key={z} position={[0, 0.0625, z]} receiveShadow castShadow material={[mats.walkSide, mats.walkSide, mats.walk, mats.walk, mats.walkSide, mats.walkSide]}>
          <boxGeometry args={[140, 0.125, 1]} />
        </mesh>
      ))}
    </group>
  );
};

// ------------------------------------------------------------------ lamps


const CONE_VERT = /* glsl */ `
varying vec2 vUv;
varying float vFacing;
void main() {
  vUv = uv;
  vec3 n = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFacing = abs(dot(n, normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`;
const CONE_FRAG = /* glsl */ `
uniform vec3 color;
uniform float strength;
varying vec2 vUv;
varying float vFacing;
void main() {
  // bright near the lantern, fading toward the ground; soft at the silhouette edges
  float a = pow(vUv.y, 1.6) * pow(vFacing, 1.8) * strength;
  gl_FragColor = vec4(color * a, a);
}`;

const Lamps: React.FC<{ t: number }> = ({ t }) => {
  const mats = useMemo(() => ({
    post: std(BLOCK_TEX.planks("#2c2630")),
    lantern: glow(BLOCK_TEX.lantern(), 3.2),
    cone: new THREE.ShaderMaterial({
      vertexShader: CONE_VERT, fragmentShader: CONE_FRAG, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, uniforms: { color: { value: new THREE.Color("#ffb45c") }, strength: { value: 0.22 } },
    }),
    pool: new THREE.MeshBasicMaterial({
      map: glowTex(), color: new THREE.Color("#ffb867"), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.45, toneMapped: false,
    }),
  }), []);
  const fxEnv = useFx();
  const imp = fxEnv.impact(t);
  const flare = 1 + 2.5 * imp;
  mats.cone.uniforms.strength.value = 0.2 * (1 + 1.5 * imp);
  mats.pool.opacity = 0.4 * (1 + imp);
  return (
    <group>
      {LAMP_X.map((x) => (
        <group key={x} position={[x, 0.125, -2.6]}>
          <mesh position={[0, 1.6, 0]} material={mats.post} castShadow>
            <boxGeometry args={[0.18, 3.2, 0.18]} />
          </mesh>
          <mesh position={[0, 3.1, 0.35]} material={mats.post} castShadow>
            <boxGeometry args={[0.14, 0.14, 0.7]} />
          </mesh>
          <mesh position={[0, 2.82, 0.62]} material={mats.lantern}>
            <boxGeometry args={[0.42, 0.42, 0.42]} />
          </mesh>
          {LIT_LAMPS.has(x) && (
            <pointLight position={[0, 2.6, 0.7]} color="#ffbb66" intensity={14 * flare} distance={13} decay={1.6} />
          )}
          <mesh position={[0, 1.3, 0.62]} material={mats.cone} renderOrder={2}>
            <coneGeometry args={[1.5, 2.6, 24, 1, true]} />
          </mesh>
          <mesh position={[0, -0.1, 0.9]} rotation-x={-Math.PI / 2} material={mats.pool} renderOrder={1}>
            <planeGeometry args={[5, 5]} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

// ------------------------------------------------------------------ sky

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 horizon; uniform vec3 mid; uniform vec3 top; uniform vec3 sunDir;
void main() {
  float h = vDir.y;
  vec3 c = mix(horizon, mid, smoothstep(-0.02, 0.22, h));
  c = mix(c, top, smoothstep(0.22, 0.75, h));
  float s = max(dot(normalize(vDir), sunDir), 0.0);
  c += vec3(1.0, 0.55, 0.3) * (pow(s, 6.0) * 0.55 + pow(s, 60.0) * 0.8);
  c += vec3(1.0, 0.8, 0.55) * pow(s, 900.0) * 3.0;
  gl_FragColor = vec4(c, 1.0);
}`;

export const FOG_COLOR = "#c98aa6";

export type SkyPalette = { horizon: string; mid: string; top: string; sun?: V3; moon?: V3; moonSize?: number };
export const SUNSET_SKY: SkyPalette = { horizon: "#ffb08a", mid: "#c06aa6", top: "#22184a" };

export const Sky: React.FC<{ t: number; palette?: SkyPalette }> = ({ t, palette = SUNSET_SKY }) => {
  const skyMat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      horizon: { value: new THREE.Color(palette.horizon) },
      mid: { value: new THREE.Color(palette.mid) },
      top: { value: new THREE.Color(palette.top) },
      sunDir: { value: new THREE.Vector3(...(palette.sun ?? [-0.75, 0.06, -0.66])).normalize() },
    },
  }), [palette]);
  const stars = useMemo(() => {
    const rnd = mulberry32(99);
    const pts: number[] = [];
    while (pts.length < 450 * 3) {
      const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2;
      const y = Math.abs(u);
      if (y < 0.3) continue;
      const r = Math.sqrt(1 - y * y);
      pts.push(Math.cos(th) * r * 380, y * 380, Math.sin(th) * r * 380);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  const moonMat = useMemo(() => new THREE.MeshBasicMaterial({
    map: BLOCK_TEX.moon(), transparent: true, fog: false, color: new THREE.Color(2.2, 2.1, 1.9), toneMapped: false,
  }), []);
  return (
    <group>
      <mesh material={skyMat} renderOrder={-1}>
        <sphereGeometry args={[400, 32, 16]} />
      </mesh>
      <points geometry={stars}>
        <pointsMaterial color="#fff6e0" size={2.2} sizeAttenuation={false} fog={false} transparent opacity={0.85} />
      </points>
      <mesh
        material={moonMat}
        position={palette.moon ?? [60, 95, -300]}
        onUpdate={(m) => m.lookAt(0, 0, 0)}
      >
        <planeGeometry args={[palette.moonSize ?? 34, palette.moonSize ?? 34]} />
      </mesh>
    </group>
  );
};

// ------------------------------------------------------------------ fireflies

const FIREFLY_COUNT = 70;

export const Fireflies: React.FC<{ t: number; amount?: number; center?: V3 }> = ({ t, amount, center = [0, 0, 0] }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => {
    const rnd = mulberry32(7);
    return Array.from({ length: FIREFLY_COUNT }, () => [rnd() * 24 - 12, rnd() * 3.5 + 0.5, rnd() * 9 - 3, rnd() * 10] as const);
  }, []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.6, 1.2), toneMapped: false }), []);
  const fade = amount ?? range(t, 6.5, 8);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    seeds.forEach(([x, y, z, k], i) => {
      const twinkle = 0.5 + 0.5 * Math.sin(t * 3 + k * 5);
      const sc = 0.07 * fade * (0.4 + 0.6 * twinkle);
      s.set(sc, sc, sc);
      m.compose(new THREE.Vector3(center[0] + x + 0.6 * noise1(t * 0.5, k), center[1] + y + 0.4 * noise1(t * 0.7, k + 3), center[2] + z + 0.6 * noise1(t * 0.4, k + 6)), q, s);
      ref.current!.setMatrixAt(i, m);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [t, seeds, fade, center]);
  return <instancedMesh ref={ref} args={[BOX, mat, FIREFLY_COUNT]} frustumCulled={false} />;
};

// ------------------------------------------------------------------ world

// ------------------------------------------------------------------ decor

const AWNING_STYLES: [string, string][] = [["#e04a5a", "#f4efe6"], ["#2fa39a", "#f4efe6"], ["#f2b33d", "#3b3b5a"]];
const SIGN_STYLES = [
  ["heart", "#ff4f9a", "#ffffff"], ["note", "#2fd3d8", "#14213d"], ["cup", "#ff9a3c", "#3a1d0e"], ["star", "#ffe14a", "#5a2a8a"],
] as const;
const FLOWER_COLORS = ["#ff5d8f", "#ffd23f", "#ff3b3b", "#b06cff"];

type BoxItem = { pos: V3; rotY?: number; scale: V3; color?: string };

const InstancedBoxes: React.FC<{ items: BoxItem[]; material: THREE.Material; castShadow?: boolean }> = ({ items, material, castShadow }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    items.forEach((it, i) => {
      q.setFromEuler(e.set(0, it.rotY ?? 0, 0));
      m.compose(new THREE.Vector3(...it.pos), q, new THREE.Vector3(...it.scale));
      ref.current!.setMatrixAt(i, m);
      if (it.color) ref.current!.setColorAt(i, col.set(it.color));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  }, [items]);
  if (!items.length) return null;
  return <instancedMesh ref={ref} args={[BOX, material, items.length]} castShadow={castShadow} receiveShadow frustumCulled={false} />;
};

const DecorLayer: React.FC<{ decor: Decor; t: number }> = ({ decor, t }) => {
  const m = useMemo(() => ({
    awnings: AWNING_STYLES.map(([a, b]) => std(awningTex(a, b), { transparent: true, alphaTest: 0.5, side: THREE.DoubleSide })),
    signs: SIGN_STYLES.map(([icon, bg, fg]) => glow(signTex(icon, bg, fg), 1.9)),
    signBack: new THREE.MeshStandardMaterial({ color: "#1d1724", roughness: 0.7 }),
    box: std(BLOCK_TEX.planks("#5a3c2a")),
    flower: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8 }),
    ac: std(acTex()),
    pole: new THREE.MeshStandardMaterial({ color: "#3a3a44", roughness: 0.6 }),
    tip: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.4, 0.4), toneMapped: false }),
  }), []);
  const items = useMemo(() => ({
    boxes: decor.boxes.map((b): BoxItem => ({ pos: b.pos, rotY: b.rotY, scale: [0.92, 0.2, 0.3] })),
    flowers: decor.flowers.map((f): BoxItem => ({ pos: f.pos, scale: [0.16, 0.16, 0.16], color: FLOWER_COLORS[f.color] })),
    acs: decor.acs.map((p): BoxItem => ({ pos: p, scale: [1.3, 0.8, 1.0] })),
  }), [decor]);
  // antenna tips blink on the beat
  const blink = 0.25 + 0.75 * useFx().beat(t);
  m.tip.color.setRGB(4 * blink, 0.35 * blink, 0.35 * blink);
  return (
    <group>
      {decor.awnings.map((a, i) => (
        <group key={`aw${i}`} position={a.pos} rotation-y={a.rotY}>
          <group rotation-x={0.32}>
            <mesh position={[0, 0, 0.55]} material={m.awnings[a.style]} castShadow receiveShadow>
              <boxGeometry args={[3, 0.1, 1.1]} />
            </mesh>
          </group>
        </group>
      ))}
      {decor.signs.map((sg, i) => (
        <group key={`sg${i}`} position={sg.pos} rotation-y={sg.rotY}>
          <mesh position={[0, 0, -0.02]} material={m.signBack}>
            <boxGeometry args={[1.75, 0.8, 0.06]} />
          </mesh>
          <mesh position={[0, 0, 0.015]} material={m.signs[sg.style]}>
            <planeGeometry args={[1.6, 0.66]} />
          </mesh>
        </group>
      ))}
      <InstancedBoxes items={items.boxes} material={m.box} castShadow />
      <InstancedBoxes items={items.flowers} material={m.flower} />
      <InstancedBoxes items={items.acs} material={m.ac} castShadow />
      {decor.antennas.map((a, i) => (
        <group key={`an${i}`} position={a.pos}>
          <mesh position={[0, a.h / 2, 0]} material={m.pole}>
            <boxGeometry args={[0.1, a.h, 0.1]} />
          </mesh>
          <mesh position={[0, a.h + 0.1, 0]} material={m.tip}>
            <boxGeometry args={[0.22, 0.22, 0.22]} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

// ------------------------------------------------------------------ clouds

const Clouds: React.FC<{ t: number }> = ({ t }) => {
  const items = useMemo(() => {
    const rnd = mulberry32(4242);
    const out: BoxItem[] = [];
    for (let c = 0; c < 18; c++) {
      const cx = -220 + rnd() * 440, cy = 42 + rnd() * 40, cz = -110 - rnd() * 120;
      const n = 5 + Math.floor(rnd() * 7);
      for (let i = 0; i < n; i++) {
        const w = 6 + rnd() * 12, d = 5 + rnd() * 9;
        const top = rnd() < 0.5;
        out.push({
          pos: [cx + (rnd() - 0.5) * 22, cy + (top ? 2.2 : 0), cz + (rnd() - 0.5) * 14],
          scale: [w, 2.2 + rnd() * 1.5, d],
          color: top ? "#ffe3ea" : "#d99ab8",
        });
      }
    }
    return out;
  }, []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffffff", fog: false }), []);
  return (
    <group position={[t * 0.9, 0, 0]}>
      <InstancedBoxes items={items} material={mat} />
    </group>
  );
};

// ------------------------------------------------------------------ puddles

const PUDDLE_SHADER = {
  name: "PuddleShader",
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    tMask: { value: null },
    strength: { value: 0.85 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vXZ;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vXZ = (modelMatrix * vec4(position, 1.0)).xz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform sampler2D tMask;
    uniform float strength;
    varying vec4 vUv;
    varying vec2 vXZ;
    void main() {
      float m = texture2D(tMask, vec2(vXZ.x / 32.0, (vXZ.y + 2.0) / 4.0)).r;
      vec3 refl = texture2DProj(tDiffuse, vUv).rgb;
      vec3 water = mix(vec3(0.03, 0.025, 0.06), refl * color, 0.9);
      gl_FragColor = vec4(water, m * strength);
    }`,
};

const Puddles: React.FC<{ res: number }> = ({ res }) => {
  const reflector = useMemo(() => {
    const r = new Reflector(new THREE.PlaneGeometry(90, 4), {
      shader: PUDDLE_SHADER, textureWidth: Math.round(res * 0.5625), textureHeight: res, clipBias: 0.003, multisample: 0, color: 0xd8d8e8,
    });
    const mat = r.material as THREE.ShaderMaterial;
    mat.uniforms.tMask.value = puddleMaskTex();
    mat.transparent = true;
    mat.depthWrite = false;
    r.rotation.x = -Math.PI / 2;
    r.position.set(0, 0.014, 0);
    r.renderOrder = 1;
    return r;
  }, [res]);
  return <primitive object={reflector} />;
};

// ------------------------------------------------------------------ world

export const World: React.FC<{ t: number; quality?: "preview" | "final"; fireflies?: number }> = ({ t, quality = "final", fireflies }) => {
  const mats = useBlockMaterials();
  const city = useMemo(generateCity, []);
  return (
    <group>
      <Sky t={t} />
      <Clouds t={t} />
      <Ground />
      <Puddles res={quality === "final" ? 960 : 480} />
      {[...city.byType.entries()].map(([type, cells]) => (
        <Blocks key={type} cells={cells} mats={mats[type]} />
      ))}
      <DecorLayer decor={city.decor} t={t} />
      <Lamps t={t} />
      <Fireflies t={t} amount={fireflies} />
    </group>
  );
};

export { makeTex, InstancedBoxes, std, glow, BLOCK_TEX };
export type { BoxItem };
