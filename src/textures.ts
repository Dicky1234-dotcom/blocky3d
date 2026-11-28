// Procedural pixel-art textures (16x16 for blocks, 8x8-ish for character parts).
// Original palette and patterns, drawn at runtime so there are no image assets.
import * as THREE from "three";
import { mulberry32 } from "./timeline";

type Draw = (ctx: CanvasRenderingContext2D, rnd: () => number, w: number, h: number) => void;

export const makeTex = (w: number, h: number, seed: number, draw: Draw) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  draw(ctx, mulberry32(seed), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapNearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
};

const hex = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const shade = (h: string, k: number) => {
  const [r, g, b] = hex(h);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
};
const px = (ctx: CanvasRenderingContext2D, x: number, y: number, col: string) => {
  ctx.fillStyle = col;
  ctx.fillRect(x, y, 1, 1);
};
const noiseFill = (base: string, spread: number): Draw => (ctx, rnd, w, h) => {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px(ctx, x, y, shade(base, 1 - spread / 2 + rnd() * spread));
};

// ------------------------------------------------------------------ blocks

export const BLOCK_TEX = {
  grass: (s = 1) => makeTex(16, 16, 11 * s, (ctx, rnd, w, h) => {
    noiseFill("#5aa04a", 0.28)(ctx, rnd, w, h);
    for (let i = 0; i < 18; i++) px(ctx, (rnd() * 16) | 0, (rnd() * 16) | 0, shade("#3f7f36", 0.9 + rnd() * 0.2));
    for (let i = 0; i < 6; i++) px(ctx, (rnd() * 16) | 0, (rnd() * 16) | 0, shade("#8fd16a", 1));
  }),
  grassSide: () => makeTex(16, 16, 12, (ctx, rnd, w, h) => {
    noiseFill("#7a5536", 0.3)(ctx, rnd, w, h);
    for (let x = 0; x < 16; x++) {
      const d = 3 + ((rnd() * 3) | 0);
      for (let y = 0; y < d; y++) px(ctx, x, y, shade("#5aa04a", 0.85 + rnd() * 0.3));
    }
  }),
  dirt: () => makeTex(16, 16, 13, noiseFill("#7a5536", 0.32)),
  cobble: () => makeTex(16, 16, 14, (ctx, rnd) => {
    noiseFill("#5d5d66", 0.15)(ctx, rnd, 16, 16);
    for (let i = 0; i < 9; i++) {
      const x = (rnd() * 13) | 0, y = (rnd() * 13) | 0, w = 3 + ((rnd() * 3) | 0), h = 2 + ((rnd() * 3) | 0);
      const k = 1.05 + rnd() * 0.35;
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) px(ctx, (x + xx) % 16, (y + yy) % 16, shade("#8a8a94", k - (yy === h - 1 ? 0.25 : 0)));
    }
  }),
  stoneBrick: () => makeTex(16, 16, 15, (ctx, rnd) => {
    noiseFill("#9a9aa3", 0.18)(ctx, rnd, 16, 16);
    for (let x = 0; x < 16; x++) { px(ctx, x, 7, "#5e5e66"); px(ctx, x, 15, "#5e5e66"); }
    for (let y = 0; y < 7; y++) { px(ctx, 7, y, "#5e5e66"); px(ctx, 15, y + 8, "#5e5e66"); }
  }),
  brick: (base = "#a8483c") => makeTex(16, 16, 16, (ctx, rnd) => {
    ctx.fillStyle = "#c9b9a6";
    ctx.fillRect(0, 0, 16, 16);
    for (let row = 0; row < 4; row++) {
      const off = row % 2 ? 4 : 0;
      for (let b = -1; b < 2; b++) {
        const k = 0.85 + rnd() * 0.3;
        for (let y = 0; y < 3; y++) for (let x = 0; x < 7; x++) {
          const xx = (b * 8 + off + x + 16) % 16;
          px(ctx, xx, row * 4 + y, shade(base, k * (0.92 + rnd() * 0.16)));
        }
      }
    }
  }),
  planks: (base = "#b58852") => makeTex(16, 16, 17, (ctx, rnd) => {
    for (let row = 0; row < 4; row++) {
      const k = 0.88 + rnd() * 0.24;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) px(ctx, x, row * 4 + y, shade(base, (y === 3 ? 0.65 : 1) * k * (0.95 + rnd() * 0.1)));
      const cut = (rnd() * 16) | 0;
      for (let y = 0; y < 3; y++) px(ctx, cut, row * 4 + y, shade(base, 0.6));
    }
  }),
  logSide: () => makeTex(16, 16, 18, (ctx, rnd) => {
    for (let x = 0; x < 16; x++) {
      const k = x % 3 === 0 ? 0.7 : 0.95 + rnd() * 0.15;
      for (let y = 0; y < 16; y++) px(ctx, x, y, shade("#6b4a2e", k * (0.93 + rnd() * 0.14)));
    }
  }),
  logTop: () => makeTex(16, 16, 19, (ctx) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      px(ctx, x, y, d > 6.5 ? "#5a3e27" : shade("#b8925e", Math.floor(d) % 2 ? 0.85 : 1));
    }
  }),
  leaves: (base = "#3f8f4a") => makeTex(16, 16, 20, (ctx, rnd) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const r = rnd();
      px(ctx, x, y, r < 0.12 ? shade(base, 0.45) : shade(base, 0.8 + rnd() * 0.4));
    }
  }),
  concrete: (base: string, seed: number) => makeTex(16, 16, 30 + seed, noiseFill(base, 0.08)),
  slate: () => makeTex(16, 16, 21, (ctx, rnd) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(ctx, x, y, shade("#3c3f5a", (y % 4 === 3 ? 0.7 : 1) * (0.9 + rnd() * 0.2)));
  }),
  /** lit window: warm glass with a dark frame and cross mullion */
  windowLit: (seed = 0) => makeTex(16, 16, 40 + seed, (ctx, rnd) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const frame = x < 2 || x > 13 || y < 2 || y > 13;
      const mull = x === 7 || x === 8 || y === 7 || y === 8;
      px(ctx, x, y, frame ? "#2b2233" : mull ? "#5a4636" : shade("#ffc46b", 0.85 + 0.25 * (1 - y / 16) + rnd() * 0.08));
    }
  }),
  windowDark: () => makeTex(16, 16, 41, (ctx, rnd) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const frame = x < 2 || x > 13 || y < 2 || y > 13;
      const mull = x === 7 || x === 8 || y === 7 || y === 8;
      const glint = x - y > 3 && x - y < 6;
      px(ctx, x, y, frame ? "#2b2233" : mull ? "#3b3346" : shade(glint ? "#6d7fb8" : "#2d3658", 0.9 + rnd() * 0.15));
    }
  }),
  lantern: () => makeTex(16, 16, 42, (ctx, rnd) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const frame = x < 2 || x > 13 || y < 2 || y > 13;
      px(ctx, x, y, frame ? "#2a2324" : shade("#ffd37a", 0.9 + rnd() * 0.2));
    }
  }),
  door: () => makeTex(16, 16, 43, (ctx, rnd) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(ctx, x, y, shade("#4b3426", (x % 5 === 0 ? 0.7 : 1) * (0.9 + rnd() * 0.2)));
    px(ctx, 12, 8, "#d8b04a");
  }),
  /** blocky square moon */
  moon: () => makeTex(16, 16, 44, (ctx, rnd) => {
    ctx.clearRect(0, 0, 16, 16);
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) px(ctx, x, y, shade("#fff3d6", 0.88 + rnd() * 0.12));
    [[4, 4], [5, 4], [4, 5], [10, 9], [11, 9], [10, 10], [11, 10], [6, 11]].forEach(([x, y]) => px(ctx, x, y, "#d9cbb0"));
  }),
};

// ------------------------------------------------------------- characters

export type Outfit = {
  skin: string;
  hair: string;
  eyes: string;
  top: string;
  topAccent: string;
  pants: string;
  shoes: string;
  longHair: boolean;
};

// Box face order in three.js: +x, -x, +y, -y, +z(front), -z(back)
const faceSet = (tex: (face: number) => THREE.Texture) => [0, 1, 2, 3, 4, 5].map(tex);

export type FaceState = { expr: "neutral" | "smile" | "cheer"; blink: boolean };
export const FACE_STATES: FaceState[] = [
  { expr: "neutral", blink: false }, { expr: "neutral", blink: true },
  { expr: "smile", blink: false }, { expr: "smile", blink: true },
  { expr: "cheer", blink: false },
];
export const faceIndex = (expr: FaceState["expr"], blink: boolean) =>
  expr === "cheer" ? 4 : (expr === "smile" ? 2 : 0) + (blink ? 1 : 0);

/** All six head faces; the front (index 4) depends on the expression. */
export const headTextures = (o: Outfit, seed: number, face: FaceState = FACE_STATES[0]) =>
  faceSet((f) => makeTex(8, 8, seed + f, (ctx, rnd) => {
    const fill = (c: string) => noiseFill(c, 0.08)(ctx, rnd, 8, 8);
    if (f === 2) return fill(o.hair); // top
    if (f === 3) return fill(o.skin); // bottom (neck)
    if (f === 5) return fill(o.hair); // back
    fill(o.skin);
    const hairRows = f === 4 ? 2 : o.longHair ? 8 : 3;
    for (let y = 0; y < hairRows; y++) for (let x = 0; x < 8; x++) px(ctx, x, y, shade(o.hair, 0.9 + rnd() * 0.2));
    if (f !== 4) return;
    if (o.longHair) for (let y = 2; y < 8; y++) { px(ctx, 0, y, o.hair); px(ctx, 7, y, o.hair); }
    px(ctx, 1, 2, o.hair); px(ctx, 6, 2, o.hair);
    const lash = shade(o.hair, 0.55);
    const happy = face.expr === "cheer";
    // brows (raised when cheering)
    px(ctx, 2, happy ? 2 : 3, shade(o.hair, 0.7)); px(ctx, 5, happy ? 2 : 3, shade(o.hair, 0.7));
    if (face.blink || happy) {
      // closed / happy eyes: a dark line, curved up at the outer pixel when happy
      px(ctx, 2, 4, lash); px(ctx, 3, 4, lash); px(ctx, 4, 4, lash); px(ctx, 5, 4, lash);
      if (happy) { px(ctx, 2, 3, skinLash(o)); px(ctx, 5, 3, skinLash(o)); }
    } else {
      px(ctx, 2, 4, "#ffffff"); px(ctx, 3, 4, o.eyes);
      px(ctx, 4, 4, o.eyes); px(ctx, 5, 4, "#ffffff");
    }
    const mouth = "#7a3b3b";
    if (face.expr === "neutral") { px(ctx, 3, 6, shade(o.skin, 0.65)); px(ctx, 4, 6, shade(o.skin, 0.65)); }
    if (face.expr === "smile") { px(ctx, 2, 5, shade(o.skin, 0.7)); px(ctx, 3, 6, mouth); px(ctx, 4, 6, mouth); px(ctx, 5, 5, shade(o.skin, 0.7)); }
    if (face.expr === "cheer") { px(ctx, 3, 6, mouth); px(ctx, 4, 6, mouth); px(ctx, 3, 7, "#4a1f24"); px(ctx, 4, 7, "#ff7a8a"); }
    const blush = face.expr === "neutral" ? "#ff9a9a" : "#ff6f8a";
    px(ctx, 1, 5, blush); px(ctx, 6, 5, blush);
  }));
const skinLash = (o: Outfit) => shade(o.skin, 0.9);

export const torsoTextures = (o: Outfit, seed: number) =>
  faceSet((f) => makeTex(8, 12, seed + f, (ctx, rnd) => {
    noiseFill(o.top, 0.1)(ctx, rnd, 8, 12);
    if (f === 4) {
      for (let x = 2; x < 6; x++) px(ctx, x, 0, o.skin); // collar
      for (let y = 4; y < 7; y++) for (let x = 2; x < 6; x++) px(ctx, x, y, o.topAccent); // chest patch
    }
    for (let x = 0; x < 8; x++) px(ctx, x, 11, shade(o.top, 0.7)); // hem
  }));

export const armTextures = (o: Outfit, seed: number) =>
  faceSet((f) => makeTex(4, 12, seed + f, (ctx, rnd) => {
    noiseFill(o.top, 0.1)(ctx, rnd, 4, 12);
    for (let y = 7; y < 12; y++) for (let x = 0; x < 4; x++) px(ctx, x, y, shade(o.skin, 0.95 + rnd() * 0.1));
    for (let x = 0; x < 4; x++) px(ctx, x, 6, o.topAccent); // cuff
  }));

export const legTextures = (o: Outfit, seed: number) =>
  faceSet((f) => makeTex(4, 12, seed + f, (ctx, rnd) => {
    noiseFill(o.pants, 0.1)(ctx, rnd, 4, 12);
    for (let y = 9; y < 12; y++) for (let x = 0; x < 4; x++) px(ctx, x, y, shade(o.shoes, 0.95 + rnd() * 0.1));
  }));

// ------------------------------------------------------------- props / fx

export const awningTex = (a: string, b: string) => makeTex(16, 16, 50, (ctx, rnd) => {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const scallop = y >= 13 && (x % 4 === 0 || x % 4 === 3) && y >= 14;
    if (scallop) { ctx.clearRect(x, y, 1, 1); continue; }
    px(ctx, x, y, shade(Math.floor(x / 4) % 2 ? b : a, 0.9 + rnd() * 0.12));
  }
});

const ICONS: Record<string, string[]> = {
  heart: ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"],
  note: ["0001110", "0001010", "0001000", "0001000", "0111000", "0111000"],
  cup: ["0010100", "0101000", "1111110", "1111101", "1111110", "0111100"],
  star: ["0001000", "0011100", "1111111", "0111110", "0110110", "1100011"],
};
export const signTex = (icon: keyof typeof ICONS, bg: string, fg: string) => makeTex(24, 10, 60, (ctx) => {
  ctx.fillStyle = "#1d1724"; ctx.fillRect(0, 0, 24, 10);
  ctx.fillStyle = bg; ctx.fillRect(1, 1, 22, 8);
  ICONS[icon].forEach((row, y) => [...row].forEach((b, x) => b === "1" && px(ctx, 2 + x, 2 + y, fg)));
  // little "text" bars
  for (let x = 11; x < 21; x++) { if (x % 3 !== 1) px(ctx, x, 3, fg); if (x % 4 !== 2) px(ctx, x, 6, shade(fg, 0.8)); }
});

export const acTex = () => makeTex(16, 16, 61, (ctx, rnd) => {
  noiseFill("#b9bcc4", 0.1)(ctx, rnd, 16, 16);
  for (let y = 3; y < 13; y += 2) for (let x = 3; x < 13; x++) px(ctx, x, y, "#6b6f78");
  for (let x = 0; x < 16; x++) { px(ctx, x, 0, "#8a8d95"); px(ctx, x, 15, "#8a8d95"); }
});

/** Street puddles: white = water. Pixel-shaped so the reflections stay blocky. */
export const puddleMaskTex = () => {
  const tex = makeTex(128, 16, 62, (ctx, rnd) => {
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 128, 16);
    for (let i = 0; i < 26; i++) {
      const cx = rnd() * 128, cy = 2 + rnd() * 12, rx = 2 + rnd() * 7, ry = 1.2 + rnd() * 2.5;
      for (let y = 0; y < 16; y++) for (let x = 0; x < 128; x++) {
        const dx = Math.min(Math.abs(x - cx), 128 - Math.abs(x - cx));
        if ((dx / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) px(ctx, x, y, "#fff");
      }
    }
  });
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
};

export const heartTex = () => makeTex(9, 8, 63, (ctx) => {
  ctx.clearRect(0, 0, 9, 8);
  ["011000110", "111101111", "111111111", "111111111", "011111110", "001111100", "000111000", "000010000"].forEach((row, y) =>
    [...row].forEach((b, x) => b === "1" && px(ctx, x, y, "#ff4f8b")));
  px(ctx, 1, 1, "#ffd0e0"); px(ctx, 2, 1, "#ffd0e0"); px(ctx, 1, 2, "#ffd0e0");
});

/** Smooth radial glow (not pixelated) for light pools and halos. */
export const glowTex = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};
