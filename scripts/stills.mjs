// Bundle once, then render a set of preview stills: node scripts/stills.mjs 0 90 240 ...
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const comp = (args.find((a) => a.startsWith("--comp=")) ?? "--comp=BlockyTest").split("=")[1];
const storyboard = (args.find((a) => a.startsWith("--sb=")) ?? "--sb=demo").split("=")[1];
const inputProps = { storyboard, noFx: args.includes("--no-fx"), quality: args.includes("--final") ? "final" : "preview", debug: Number((args.find((a) => a.startsWith("--debug=")) ?? "--debug=0").split("=")[1]) };
const frames = args.filter((a) => !a.startsWith("--")).map(Number);
const onBrowserLog = (log) => {
  if (!/Clock: This module/.test(log.text)) console.log(`[browser ${log.type}] ${log.text}`);
};
const outDir = path.join(root, "out", "stills");
fs.mkdirSync(outDir, { recursive: true });

const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts") });
const chromiumOptions = { gl: "angle" };
const composition = await selectComposition({ serveUrl, id: comp, chromiumOptions, inputProps });
for (const frame of frames) {
  const t0 = Date.now();
  const output = path.join(outDir, `${comp === "BlockyTest" ? "f" : "d"}${String(frame).padStart(4, "0")}.jpg`);
  await renderStill({ serveUrl, composition, frame, output, imageFormat: "jpeg", jpegQuality: 90, chromiumOptions, inputProps, onBrowserLog });
  console.log(`frame ${frame} -> ${output} (${Date.now() - t0} ms)`);
}
