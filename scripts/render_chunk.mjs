// Render one slice of the video (for distributed rendering, e.g. a GitHub Actions matrix).
//   node scripts/render_chunk.mjs --chunk 3 --chunks 20 [--composition Director --storyboard demo] [--quality final] [--gl swangle]
// Writes out/chunks/chunk-03.mp4 (silent H.264). scripts/combine.mjs joins the chunks and adds the audio.
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const chunk = Number(arg("chunk", "0"));
const chunks = Number(arg("chunks", "1"));
const quality = arg("quality", "final");
const gl = arg("gl", os.platform() === "linux" ? "swangle" : "angle");
const concurrency = Number(arg("concurrency", String(Math.max(1, Math.min(4, os.cpus().length - 1)))));
const id = arg("composition", "BlockyTest");
const storyboard = arg("storyboard", "demo");

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "out", "chunks");
fs.mkdirSync(outDir, { recursive: true });

const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts") });
const inputProps = { quality, storyboard };
const composition = await selectComposition({ serveUrl, id, inputProps, chromiumOptions: { gl } });
const total = composition.durationInFrames;
// uneven totals are fine: every chunk gets ceil(total / chunks) frames, the last one gets the rest
const per = Math.ceil(total / chunks);
const first = chunk * per;
if (first >= total) {
  console.log(`chunk ${chunk}: nothing to render (${total} frames already covered)`);
  process.exit(0);
}
const frameRange = [first, Math.min(total, first + per) - 1];
const frames = frameRange[1] - frameRange[0] + 1;
const outputLocation = path.join(outDir, `chunk-${String(chunk).padStart(2, "0")}.mp4`);

console.log(`chunk ${chunk + 1}/${chunks}: frames ${frameRange[0]}-${frameRange[1]}, quality=${quality}, gl=${gl}, concurrency=${concurrency}`);
const t0 = Date.now();
let last = 0;
await renderMedia({
  serveUrl, composition, inputProps, codec: "h264", crf: 18, x264Preset: "veryfast", frameRange, muted: true,
  outputLocation, concurrency, chromiumOptions: { gl }, timeoutInMilliseconds: 600000,
  onProgress: ({ renderedFrames }) => {
    if (renderedFrames - last >= 5 || renderedFrames === frames) {
      last = renderedFrames;
      const s = (Date.now() - t0) / 1000;
      console.log(`  ${renderedFrames}/${frames} frames, ${s.toFixed(0)}s (${(s / Math.max(1, renderedFrames)).toFixed(1)} s/frame)`);
    }
  },
});
fs.writeFileSync(outputLocation.replace(/\.mp4$/, ".json"), JSON.stringify({ chunk, chunks, frames, total, fps: composition.fps }));
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s -> ${outputLocation}`);
