// Find the fastest way this machine can render the scene.
// For each Chrome build x OpenGL backend: report the WebGL renderer string (real GPU vs SwiftShader)
// and time a few heavy frames of BlockyTest. Writes out/gpu_check.json with the best combo.
//
//   node scripts/gpucheck.mjs                 # try all combos for this OS
//   node scripts/gpucheck.mjs angle           # only these backends
import { bundle } from "@remotion/bundler";
import { ensureBrowser, openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "out");
fs.mkdirSync(outDir, { recursive: true });

const isLinux = os.platform() === "linux";
const wanted = process.argv.slice(2);
const backends = wanted.length ? wanted : isLinux ? ["angle-egl", "vulkan", "egl", "angle", "swangle"] : ["angle", "swangle"];
const modes = isLinux ? ["headless-shell", "chrome-for-testing"] : ["headless-shell"];
const GPU_RE = /nvidia|tesla|geforce|quadro|rtx|t4|p100|a100|a10g|l4|radeon|intel/i;
const SOFT_RE = /swiftshader|llvmpipe|software|softpipe|NO_WEBGL/i;
// Time a real video segment (stills are dominated by page setup). Impact section = heaviest frames.
const GPU_FRAMES = [600, 629]; // 30 frames
const SOFT_FRAMES = [600, 607]; // software rendering is slow: only 8 frames

console.log(`Bundling ${root} ...`);
const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts") });

const results = [];
for (const chromeMode of modes) {
  try {
    await ensureBrowser({ chromeMode, logLevel: "error" });
  } catch (e) {
    console.log(`[${chromeMode}] could not download browser: ${e.message}`);
    continue;
  }
  for (const gl of backends) {
    const label = `${chromeMode} + ${gl}`;
    let browser;
    try {
      browser = await openBrowser("chrome", { chromeMode, chromiumOptions: { gl }, logLevel: "error" });
      let renderer = "unknown";
      const onBrowserLog = (log) => {
        const m = /GPU_RENDERER=(.*)/.exec(log.text);
        if (m) renderer = m[1];
      };
      const check = await selectComposition({ serveUrl, id: "GpuCheck", puppeteerInstance: browser, chromeMode, logLevel: "error" });
      await renderStill({
        serveUrl, composition: check, frame: 0, output: path.join(outDir, "gpucheck.png"),
        puppeteerInstance: browser, onBrowserLog, chromeMode, timeoutInMilliseconds: 60000, logLevel: "error",
      });
      const isGpu = GPU_RE.test(renderer) && !SOFT_RE.test(renderer);
      // Software rendering is slow and all software modes perform alike: time it once at most.
      if (!isGpu && results.some((r) => r.msPerFrame)) {
        console.log(`[${label}] SOFT renderer="${renderer}" (skipped timing: already measured another mode)`);
        results.push({ chromeMode, gl, renderer, isGpu, msPerFrame: null });
        continue;
      }
      const comp = await selectComposition({ serveUrl, id: "BlockyTest", puppeteerInstance: browser, chromeMode, logLevel: "error" });
      const frameRange = isGpu ? GPU_FRAMES : SOFT_FRAMES;
      const n = frameRange[1] - frameRange[0] + 1;
      const t0 = Date.now();
      await renderMedia({
        serveUrl, composition: comp, codec: "h264", frameRange, outputLocation: path.join(outDir, "gpucheck.mp4"),
        puppeteerInstance: browser, chromeMode, concurrency: 1, muted: true, timeoutInMilliseconds: 180000, logLevel: "error",
      });
      const msPerFrame = Math.round((Date.now() - t0) / n);
      results.push({ chromeMode, gl, renderer, isGpu, msPerFrame });
      console.log(`[${label}] ${isGpu ? "GPU " : "SOFT"} ${msPerFrame} ms/frame  renderer="${renderer}"`);
    } catch (e) {
      results.push({ chromeMode, gl, error: String(e.message).split("\n")[0] });
      console.log(`[${label}] FAILED: ${String(e.message).split("\n")[0]}`);
    } finally {
      await browser?.close({ silent: true }).catch(() => {});
    }
  }
}

const ok = results.filter((r) => !r.error && r.msPerFrame);
const pick = (list) => list.sort((a, b) => a.msPerFrame - b.msPerFrame)[0];
const best = pick(ok.filter((r) => r.isGpu)) ?? pick(ok) ?? null;
fs.writeFileSync(path.join(outDir, "gpu_check.json"), JSON.stringify({ best, results }, null, 2));

console.log("\n=== Result ===");
if (!best) {
  console.log("No working renderer found.");
  process.exit(1);
}
const est = (best.msPerFrame * 900) / 1000 / 60;
console.log(`Best: ${best.chromeMode} + ${best.gl} -> ${best.isGpu ? "REAL GPU" : "SOFTWARE (CPU) rendering"}: ${best.renderer}`);
console.log(`~${best.msPerFrame} ms/frame at concurrency 1 -> roughly ${est.toFixed(1)} min for the 900-frame video (less with --concurrency)`);
