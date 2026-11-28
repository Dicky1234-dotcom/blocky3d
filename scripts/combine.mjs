// Join out/chunks/chunk-*.mp4 into one video and add the soundtrack.
//   node scripts/combine.mjs [--out out/blocky_final.mp4]
// Chunks share identical H.264 settings, so the ffmpeg concat demuxer can join them without re-encoding.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const root = path.resolve(import.meta.dirname, "..");
const out = path.resolve(root, arg("out", "out/blocky_final.mp4"));
const dir = path.join(root, "out", "chunks");
const videoFiles = fs.readdirSync(dir).filter((f) => /^chunk-\d+\.mp4$/.test(f)).sort().map((f) => path.join(dir, f));
if (!videoFiles.length) throw new Error(`no chunks in ${dir}`);

const manifests = videoFiles.map((f) => JSON.parse(fs.readFileSync(f.replace(/\.mp4$/, ".json"), "utf8")));
const total = manifests[0].total;
const covered = manifests.reduce((n, m) => n + m.frames, 0);
if (covered !== total) throw new Error(`chunks cover ${covered} of ${total} frames - a chunk is missing`);
console.log(`${videoFiles.length} chunks = ${covered} frames`);

const list = path.join(dir, "concat.txt");
fs.writeFileSync(list, videoFiles.map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n") + "\n");

// Remotion ships its own ffmpeg; use it so no system install is needed.
const ffmpeg = (args) => {
  const cmd = ["remotion", "ffmpeg", ...args].map((a) => (/[\s'"]/.test(a) ? `"${a}"` : a)).join(" ");
  execFileSync(`npx ${cmd}`, { stdio: "inherit", shell: true, cwd: root });
};

// The composition's only audio is public/beat.wav from frame 0 at full volume, so mux it directly.
const wav = path.join(root, "public", "beat.wav");
ffmpeg(["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-i", wav,
  "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out]);
console.log(`wrote ${out}`);
