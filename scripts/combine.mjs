// Join out/chunks/chunk-*.mp4 into one video and add the soundtrack.
//   node scripts/combine.mjs [--out out/blocky_final.mp4] [--fps 60]
import { combineChunks } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const root = path.resolve(import.meta.dirname, "..");
const out = path.resolve(root, arg("out", "out/blocky_final.mp4"));
const fps = Number(arg("fps", "60"));
const dir = path.join(root, "out", "chunks");
const videoFiles = fs.readdirSync(dir).filter((f) => /^chunk-\d+\.mp4$/.test(f)).sort().map((f) => path.join(dir, f));
if (!videoFiles.length) throw new Error(`no chunks in ${dir}`);

const probeFrames = (file) =>
  Number(execFileSync("npx", ["remotion", "ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames",
    "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", file], { encoding: "utf8", shell: process.platform === "win32" }).trim());
const framesPerChunk = probeFrames(videoFiles[0]);
const total = framesPerChunk * videoFiles.length;
console.log(`${videoFiles.length} chunks x ${framesPerChunk} frames = ${total} frames`);

const silent = path.join(root, "out", "video_only.mp4");
await combineChunks({
  outputLocation: silent, videoFiles, audioFiles: [], codec: "h264", fps, framesPerChunk,
  preferLossless: false, compositionDurationInFrames: total,
});

// The composition's only audio is public/beat.wav from frame 0 at full volume, so mux it directly.
const wav = path.join(root, "public", "beat.wav");
execFileSync("npx", ["remotion", "ffmpeg", "-y", "-loglevel", "error", "-i", silent, "-i", wav,
  "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out],
  { stdio: "inherit", shell: process.platform === "win32" });
console.log(`wrote ${out}`);
