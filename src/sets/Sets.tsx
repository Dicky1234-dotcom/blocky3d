// Modular sets for the director. Each set brings its own lights, fog and sky.
//   street   the procedural block city (existing World)
//   theater  diorama stage: proscenium arch, curtains that open, painted skyline backdrop, seats, spots
//   pier     wooden pier over reflective night water, lanterns, moon, distant skyline
import React, { useMemo } from "react";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { BLOCK_TEX, makeTex } from "../textures";
import { Fireflies, InstancedBoxes, BoxItem, Sky, World, FOG_COLOR, std, glow } from "../World";
import { V3, clamp, easeInOutCubic, mulberry32 } from "../timeline";
import { useFx } from "../fx";
import { Quality } from "../Post";

export type SetProps = { t: number; tau: number; quality: Quality };

// ------------------------------------------------------------------ street
export const StreetSet: React.FC<SetProps> = ({ t, quality }) => (
  <>
    <fog attach="fog" args={[FOG_COLOR, 38, 150]} />
    <hemisphereLight args={["#a596ff", "#4a2f3a", 1.1]} />
    <ambientLight intensity={0.18} />
    <directionalLight
      position={[-34, 26, 30]} intensity={2.6} color="#ffb184" castShadow
      shadow-mapSize={[2048, 2048]} shadow-camera-left={-40} shadow-camera-right={40} shadow-camera-top={40}
      shadow-camera-bottom={-40} shadow-camera-near={1} shadow-camera-far={160} shadow-bias={-0.0004} shadow-normalBias={0.03}
    />
    <World t={t} quality={quality} fireflies={1} />
  </>
);

// ------------------------------------------------------------------ theater
const velvetTex = () => makeTex(16, 16, 70, (ctx, rnd) => {
  for (let x = 0; x < 16; x++) {
    const fold = 0.7 + 0.3 * Math.sin((x / 16) * Math.PI * 4);
    for (let y = 0; y < 16; y++) {
      const k = fold * (0.92 + rnd() * 0.12);
      ctx.fillStyle = `rgb(${Math.round(170 * k)},${Math.round(22 * k)},${Math.round(40 * k)})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
});

const backdropTex = () => {
  const W = 96, H = 56;
  return makeTex(W, H, 71, (ctx, rnd) => {
    for (let y = 0; y < H; y++) {
      const k = y / H;
      const r = Math.round(30 + 90 * k), g = Math.round(20 + 40 * k), b = Math.round(70 + 60 * k);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, y, W, 1);
    }
    for (let i = 0; i < 70; i++) { ctx.fillStyle = "#fff6dd"; ctx.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * H * 0.5), 1, 1); }
    ctx.fillStyle = "#fff1c9"; ctx.fillRect(70, 7, 8, 8); // pixel moon
    ctx.fillStyle = "#e9d9b0"; ctx.fillRect(72, 9, 2, 2);
    let x = 0;
    while (x < W) {
      const w = 6 + Math.floor(rnd() * 9), h = 14 + Math.floor(rnd() * 26);
      ctx.fillStyle = rnd() < 0.5 ? "#2a1f45" : "#352653";
      ctx.fillRect(x, H - h, w, h);
      for (let wy = H - h + 2; wy < H - 2; wy += 3) for (let wx = x + 1; wx < x + w - 1; wx += 2)
        if (rnd() < 0.45) { ctx.fillStyle = rnd() < 0.8 ? "#ffcf6b" : "#7fd3ff"; ctx.fillRect(wx, wy, 1, 1); }
      x += w + (rnd() < 0.3 ? 1 : 0);
    }
  });
};

export const THEATER = {
  stageTop: 1,
  stageCenter: [0, 1, -2.5] as V3,
  marquee: [0, 8.75, 0.75] as V3,
};

export const TheaterSet: React.FC<SetProps> = ({ t, tau }) => {
  const fx = useFx();
  const m = useMemo(() => {
    const planks = BLOCK_TEX.planks("#6e4b33");
    const floor = planks.clone(); floor.repeat.set(18, 16); floor.needsUpdate = true;
    const stage = planks.clone(); stage.repeat.set(12, 5.5); stage.needsUpdate = true;
    const wall = BLOCK_TEX.brick("#d98a9a");
    const wallT = wall.clone(); wallT.repeat.set(16, 12); wallT.needsUpdate = true;
    return {
      floor: std(floor),
      stage: std(stage),
      skirt: std(velvetTex()),
      wall: std(wallT),
      column: std(BLOCK_TEX.stoneBrick()),
      gold: new THREE.MeshStandardMaterial({ color: "#d8a23a", roughness: 0.35, metalness: 0.6 }),
      curtain: new THREE.MeshStandardMaterial({ map: velvetTex(), roughness: 0.85 }),
      backdrop: new THREE.MeshBasicMaterial({ map: backdropTex(), color: new THREE.Color(1.25, 1.2, 1.3), toneMapped: true }),
      seat: new THREE.MeshStandardMaterial({ color: "#6a1424", roughness: 0.8 }),
      foot: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.4, 1.2), toneMapped: false }),
    };
  }, []);
  const seats = useMemo(() => {
    const out: BoxItem[] = [];
    for (const z of [4.2, 5.8, 7.4]) for (let x = -7; x <= 7; x += 1.1) {
      if (Math.abs(x) < 0.9) continue; // aisle
      out.push({ pos: [x, 0.55, z], scale: [0.9, 1.1, 0.5] });
    }
    return out;
  }, []);
  const feet = useMemo(() => Array.from({ length: 15 }, (_, i): BoxItem => ({ pos: [-5.6 + i * 0.8, 1.05, -0.45], scale: [0.22, 0.1, 0.12] })), []);
  // curtains slide open over the first beat or so of the shot
  const open = easeInOutCubic(clamp(tau / 0.9));
  const curtainX = 2.4 + 2.6 * open;
  const spot = 120 * (1 + 0.6 * fx.kick(t) + 2 * fx.impact(t));
  return (
    <>
      <color attach="background" args={["#140a1c"]} />
      <fog attach="fog" args={["#140a1c", 18, 45]} />
      <hemisphereLight args={["#7d6bd6", "#2a1424", 0.55]} />
      <ambientLight intensity={0.12} />
      {[-4.2, 4.2].map((x) => (
        <spotLight key={x} position={[x, 9.5, 7]} angle={0.42} penumbra={0.6} intensity={spot} distance={30} decay={1.6}
          color={x < 0 ? "#ffd7a8" : "#ffb7d9"} castShadow={x < 0} shadow-mapSize={[1024, 1024]} shadow-bias={-0.0005}
          onUpdate={(l: THREE.SpotLight) => { l.target.position.set(0, 1, -2.5); l.target.updateMatrixWorld(); }} />
      ))}
      <pointLight position={[0, 2.2, -1]} intensity={8} distance={9} decay={1.8} color="#ffb874" />

      {/* room */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 2]} material={m.floor} receiveShadow><planeGeometry args={[18, 16]} /></mesh>
      {[-9, 9].map((x) => (
        <mesh key={x} position={[x, 6, -0.5]} rotation-y={x < 0 ? Math.PI / 2 : -Math.PI / 2} material={m.wall} receiveShadow>
          <planeGeometry args={[16, 12]} />
        </mesh>
      ))}
      {/* stage */}
      <mesh position={[0, 0.5, -3.25]} material={[m.skirt, m.skirt, m.stage, m.stage, m.skirt, m.skirt]} castShadow receiveShadow>
        <boxGeometry args={[12, 1, 5.5]} />
      </mesh>
      <mesh position={[0, 4.6, -6]} material={m.backdrop}><planeGeometry args={[12.5, 7.3]} /></mesh>
      {/* proscenium */}
      {[-6.6, 6.6].map((x) => (
        <group key={x}>
          <mesh position={[x, 4.25, 0]} material={m.column} castShadow receiveShadow><boxGeometry args={[1.2, 8.5, 1]} /></mesh>
          <mesh position={[x, 0.15, 0]} material={m.gold}><boxGeometry args={[1.45, 0.3, 1.2]} /></mesh>
          <mesh position={[x, 8.35, 0]} material={m.gold}><boxGeometry args={[1.45, 0.3, 1.2]} /></mesh>
        </group>
      ))}
      <mesh position={[0, 9.1, 0]} material={m.column} castShadow><boxGeometry args={[14.4, 1.4, 1]} /></mesh>
      <mesh position={[0, 8.4, 0.05]} material={m.gold}><boxGeometry args={[12.2, 0.16, 1.05]} /></mesh>
      {/* curtains + valance */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * curtainX, 4.55, -0.35]} material={m.curtain} castShadow>
          <boxGeometry args={[4.6 - 1.6 * open, 7.3, 0.25]} />
        </mesh>
      ))}
      <mesh position={[0, 7.75, -0.3]} material={m.curtain}><boxGeometry args={[12.2, 1.1, 0.3]} /></mesh>
      <mesh position={[0, 7.18, -0.12]} material={m.gold}><boxGeometry args={[12.2, 0.1, 0.1]} /></mesh>
      {/* footlights + seats */}
      <InstancedBoxes items={feet} material={m.foot} />
      <InstancedBoxes items={seats} material={m.seat} castShadow />
    </>
  );
};

// ------------------------------------------------------------------ pier
const WATER_SHADER = {
  name: "NightWater",
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    time: { value: 0 }, tint: { value: new THREE.Color("#0b1030") },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vW;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vW = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform vec3 tint;
    uniform float time;
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    varying vec3 vW;
    void main() {
      // blocky ripples: quantised sine waves distort the reflection
      vec2 q = floor(vW.xz * 2.0) / 2.0;
      float w = sin(q.x * 0.9 + time * 1.6) * 0.5 + sin(q.y * 1.3 - time * 1.1) * 0.5;
      vec4 uv = vUv;
      uv.x += w * 0.012 * uv.w;
      uv.y += w * 0.006 * uv.w;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      gl_FragColor = vec4(mix(tint, refl * color, 0.78), 1.0);
    }`,
};

export const PIER = {
  deckTop: 0.7,
  end: -12,
};

export const PierSet: React.FC<SetProps & { reflectRes?: number }> = ({ t, quality }) => {
  const water = useMemo(() => {
    const res = quality === "final" ? 900 : 480;
    const r = new Reflector(new THREE.PlaneGeometry(500, 500), {
      shader: WATER_SHADER, textureWidth: Math.round(res * 0.5625), textureHeight: res, clipBias: 0.003, multisample: 0, color: 0xb8c4ff,
    });
    r.rotation.x = -Math.PI / 2;
    return r;
  }, [quality]);
  (water.material as THREE.ShaderMaterial).uniforms.time.value = t;

  const m = useMemo(() => {
    const deckT = BLOCK_TEX.planks("#8a6a4a").clone(); deckT.repeat.set(4, 46); deckT.needsUpdate = true;
    return {
      deck: std(deckT),
      log: std(BLOCK_TEX.logSide()),
      lantern: glow(BLOCK_TEX.lantern(), 3.4),
      city: new THREE.MeshStandardMaterial({ color: "#1c1838", roughness: 1 }),
      win: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.7), toneMapped: false }),
    };
  }, []);
  const posts = useMemo(() => {
    const items: BoxItem[] = [];
    for (let z = -12; z <= 30; z += 3) for (const x of [-1.6, 1.6]) {
      items.push({ pos: [x, -0.2, z], scale: [0.3, 1.8, 0.3] });
      items.push({ pos: [x, 1.2, z], scale: [0.18, 1.0, 0.18] });
    }
    return items;
  }, []);
  const lanterns = useMemo(() => {
    const out: V3[] = [];
    for (let z = -12; z <= 30; z += 6) for (const x of [-1.6, 1.6]) out.push([x, 1.85, z]);
    return out;
  }, []);
  const city = useMemo(() => {
    const r = mulberry32(5150);
    const bld: BoxItem[] = [], win: BoxItem[] = [];
    for (let x = -120; x < 120; ) {
      const w = 4 + r() * 7, h = 6 + r() * 30, z = -85 - r() * 25;
      bld.push({ pos: [x + w / 2, h / 2, z], scale: [w, h, 6] });
      for (let wy = 2; wy < h - 1; wy += 1.6) for (let wx = 0.8; wx < w - 0.6; wx += 1.2)
        if (r() < 0.35) win.push({ pos: [x + wx, wy, z + 3.05], scale: [0.5, 0.7, 0.05] });
      x += w + r() * 2;
    }
    return { bld, win };
  }, []);
  return (
    <>
      <color attach="background" args={["#0b0b1e"]} />
      <fog attach="fog" args={["#16163a", 30, 190]} />
      <Sky t={t} palette={{ horizon: "#4b2f78", mid: "#1d1a4a", top: "#06071a", sun: [0.2, 0.1, -1], moon: [-18, 26, -160], moonSize: 30 }} />
      <hemisphereLight args={["#7083e0", "#120c24", 0.55]} />
      <directionalLight position={[-12, 18, -60]} intensity={1.1} color="#b9c6ff" castShadow
        shadow-mapSize={[1024, 1024]} shadow-camera-left={-12} shadow-camera-right={12} shadow-camera-top={12}
        shadow-camera-bottom={-12} shadow-camera-near={1} shadow-camera-far={120} shadow-bias={-0.0005} />
      {[-12, -6].map((z) => <pointLight key={z} position={[0, 2, z]} intensity={9} distance={10} decay={1.7} color="#ffb867" />)}
      <primitive object={water} />
      <mesh position={[0, PIER.deckTop - 0.15, 9]} material={m.deck} castShadow receiveShadow><boxGeometry args={[3.5, 0.3, 42]} /></mesh>
      <InstancedBoxes items={posts} material={m.log} castShadow />
      {lanterns.map((p, i) => (
        <mesh key={i} position={p} material={m.lantern}><boxGeometry args={[0.36, 0.36, 0.36]} /></mesh>
      ))}
      <InstancedBoxes items={city.bld} material={m.city} />
      <InstancedBoxes items={city.win} material={m.win} />
      <Fireflies t={t} amount={1} center={[0, 0.2, -14]} />
    </>
  );
};

export const SetView: React.FC<SetProps & { set: string }> = ({ set, ...p }) => {
  if (set === "theater") return <TheaterSet {...p} />;
  if (set === "pier") return <PierSet {...p} />;
  return <StreetSet {...p} />;
};
