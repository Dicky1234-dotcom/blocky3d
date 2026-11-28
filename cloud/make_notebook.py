"""Generate cloud/blocky3d_render.ipynb (runs on Kaggle and Google Colab).

    python cloud/make_notebook.py
"""
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent / "blocky3d_render.ipynb"

md = lambda s: {"cell_type": "markdown", "metadata": {}, "source": s.strip("\n")}
code = lambda s: {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": s.strip("\n")}

cells = [
md(r"""
# blocky3d - cloud GPU render (Kaggle / Colab)

Renders the Remotion + Three.js voxel edit on a free cloud GPU.

**Kaggle**
1. *Create > New Notebook*, then *File > Import Notebook* and pick this `.ipynb`.
2. Right panel *Settings*: **Accelerator = GPU T4 x2** (or P100), **Internet = On** (needs a phone-verified account).
3. *Add Input > Upload* `blocky3d_project.zip` as a new Dataset (any name).
4. *Run All*. Or *Save Version > Save & Run All* to render in the background with the tab closed.
   The MP4 appears under *Output* (`/kaggle/working`).

**Google Colab**
1. *File > Upload notebook*, pick this `.ipynb`.
2. *Runtime > Change runtime type > T4 GPU*.
3. *Run all*. When asked, upload `blocky3d_project.zip` (or put it in your Drive root and set `USE_DRIVE = True`).

Step 4 is the important one: it reports whether headless Chrome really draws on the NVIDIA GPU
(`REAL GPU`) or fell back to CPU software rendering (`SOFTWARE`). Software is likely *slower* than a laptop.
"""),
code(r"""
# ---------------- settings ----------------
COMPOSITION = "BlockyTest"
OUTPUT_NAME = "blocky_test.mp4"
SCALE = 1.0          # 0.5 = fast draft at 540x960
USE_DRIVE = False    # Colab only: read the zip from / save the MP4 to Google Drive
LAPTOP_MS_PER_FRAME = 773  # baseline: Intel HD 520 laptop, same test segment
# ------------------------------------------

import glob, json, os, shutil, subprocess, sys, time

ON_KAGGLE = os.path.exists("/kaggle/input")
ON_COLAB = "google.colab" in sys.modules or "COLAB_RELEASE_TAG" in os.environ
WORK = "/tmp/blocky3d"
OUT_DIR = "/kaggle/working" if ON_KAGGLE else "/content"
ENV = os.environ.copy()
ENV["PATH"] = "/opt/node/bin:" + ENV["PATH"]
ENV["DEBIAN_FRONTEND"] = "noninteractive"
SUDO = "" if os.geteuid() == 0 else "sudo "

def sh(cmd, check=True, quiet=False):
    print(f"$ {cmd}", flush=True)
    p = subprocess.Popen(cmd, shell=True, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=ENV)
    lines = []
    for line in p.stdout:
        lines.append(line)
        if not quiet:
            print(line, end="", flush=True)
    p.wait()
    if check and p.returncode != 0:
        if quiet:
            print("".join(lines[-40:]))
        raise RuntimeError(f"command failed ({p.returncode}): {cmd}")
    return "".join(lines)

print("platform:", "Kaggle" if ON_KAGGLE else "Colab" if ON_COLAB else "other", "| CPUs:", os.cpu_count())
sh("nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv", check=False)
"""),
md("## 1. Find and unpack the project"),
code(r"""
def find_project():
    if ON_KAGGLE:
        for pj in glob.glob("/kaggle/input/**/package.json", recursive=True):
            if "node_modules" in pj:
                continue
            try:
                if json.load(open(pj)).get("name") == "blocky3d":
                    return "dir", os.path.dirname(pj)
            except Exception:
                pass
        zips = glob.glob("/kaggle/input/**/blocky3d_project*.zip", recursive=True)
        return ("zip", zips[0]) if zips else None
    candidates = glob.glob("/content/blocky3d_project*.zip")
    if USE_DRIVE:
        from google.colab import drive
        drive.mount("/content/drive")
        candidates += glob.glob("/content/drive/MyDrive/blocky3d_project*.zip")
    if candidates:
        return "zip", candidates[0]
    if ON_COLAB:
        from google.colab import files
        print("Upload blocky3d_project.zip:")
        up = files.upload()
        name = next(iter(up))
        return "zip", os.path.abspath(name)
    return None

found = find_project()
if not found:
    raise SystemExit("blocky3d_project.zip not found - on Kaggle, add it with 'Add Input > Upload' first.")
kind, src = found
shutil.rmtree(WORK, ignore_errors=True)
if kind == "zip":
    shutil.unpack_archive(src, WORK)
else:
    shutil.copytree(src, WORK)
print(kind, src, "->", WORK)
print(sorted(os.listdir(WORK)))
"""),
md("## 2. System libraries for headless Chrome + Node.js"),
code(r"""
APT = ("libnss3 libdbus-1-3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 "
       "libxdamage1 libxfixes3 libxrandr2 libgbm1 libpango-1.0-0 libcairo2 libasound2 libxshmfence1 libx11-xcb1 "
       "libgtk-3-0 fonts-liberation libegl1 libgles2 libgl1 libglvnd0 libvulkan1 vulkan-tools pciutils curl xz-utils").split()
sh(f"{SUDO}apt-get update -qq", quiet=True, check=False)
try:
    sh(f"{SUDO}apt-get install -y -qq {' '.join(APT)}", quiet=True)
except RuntimeError:
    print("bulk install failed, installing one by one")
    for pkg in APT:
        try:
            sh(f"{SUDO}apt-get install -y -qq {pkg}", quiet=True)
        except RuntimeError:
            alt = {"libasound2": "libasound2t64", "libgtk-3-0": "libgtk-3-0t64", "libcups2": "libcups2t64"}.get(pkg)
            if alt:
                sh(f"{SUDO}apt-get install -y -qq {alt}", quiet=True, check=False)

def node_major():
    try:
        v = subprocess.run("node -v", shell=True, capture_output=True, text=True, env=ENV).stdout.strip()
        return int(v.lstrip("v").split(".")[0])
    except Exception:
        return 0

if node_major() < 20:
    NODE = "v22.12.0"
    sh(f"curl -fsSL https://nodejs.org/dist/{NODE}/node-{NODE}-linux-x64.tar.xz -o /tmp/node.tar.xz")
    sh(f"{SUDO}mkdir -p /opt/node && {SUDO}tar -xJf /tmp/node.tar.xz -C /opt/node --strip-components=1")
sh("node -v && npm -v")
"""),
md("## 3. Install the project's npm packages"),
code(r"""
t0 = time.time()
sh(f"cd {WORK} && npm ci --no-audit --no-fund --loglevel=error")
print(f"npm ci took {time.time() - t0:.0f}s")
"""),
md(r"""
## 4. GPU check - does Chrome really use the NVIDIA card?

Tries every Chrome build x OpenGL backend, prints the WebGL renderer string, and times a 30-frame segment.
Look for `REAL GPU` and compare the ms/frame with the laptop baseline (773 ms/frame).
"""),
code(r"""
def gpu_check():
    sh(f"cd {WORK} && node scripts/gpucheck.mjs", check=False)
    path = f"{WORK}/out/gpu_check.json"
    return json.load(open(path)) if os.path.exists(path) else {"best": None, "results": []}

check = gpu_check()
best = check["best"]
if best:
    print(f"\nspeed vs laptop: {LAPTOP_MS_PER_FRAME / best['msPerFrame']:.1f}x  ({best['msPerFrame']} vs {LAPTOP_MS_PER_FRAME} ms/frame)")
    print("REAL GPU" if best["isGpu"] else "SOFTWARE rendering - run step 5 to try installing the NVIDIA graphics libraries")
"""),
md(r"""
## 5. (Only if step 4 said SOFTWARE) Try installing NVIDIA's graphics libraries

Cloud notebooks ship the NVIDIA *compute* (CUDA) libraries but often not the *graphics* ones (EGL / Vulkan) that
Chrome needs. This extracts the exact driver version already running and adds only the missing user-space libraries.
Experimental: if it still reports SOFTWARE afterwards, this platform can't do GPU WebGL - use a rented GPU instead.
"""),
code(r"""
if best and best.get("isGpu"):
    print("Already on the GPU - nothing to do.")
else:
    ver = sh("nvidia-smi --query-gpu=driver_version --format=csv,noheader", quiet=True).strip().splitlines()[0]
    print("driver version:", ver)
    run = f"/tmp/NVIDIA-{ver}.run"
    for url in (f"https://us.download.nvidia.com/tesla/{ver}/NVIDIA-Linux-x86_64-{ver}.run",
                f"https://us.download.nvidia.com/XFree86/Linux-x86_64/{ver}/NVIDIA-Linux-x86_64-{ver}.run"):
        if subprocess.run(f"curl -fsSL {url} -o {run}", shell=True, env=ENV).returncode == 0:
            print("downloaded", url)
            break
    else:
        raise SystemExit(f"Could not download NVIDIA driver {ver}; GPU WebGL is not available here.")
    shutil.rmtree("/tmp/nvdrv", ignore_errors=True)
    sh(f"sh {run} --extract-only --target /tmp/nvdrv", quiet=True)
    libdir = "/usr/lib/x86_64-linux-gnu"
    added = []
    for f in glob.glob("/tmp/nvdrv/*.so*"):
        dest = os.path.join(libdir, os.path.basename(f))
        if not os.path.exists(dest):  # never overwrite the CUDA libs the container already has
            sh(f"{SUDO}cp {f} {dest}", quiet=True)
            added.append(os.path.basename(f))
    print(f"added {len(added)} libraries:", ", ".join(sorted(added)[:12]), "...")
    egl = '{"file_format_version":"1.0.0","ICD":{"library_path":"libEGL_nvidia.so.0"}}'
    vk = '{"file_format_version":"1.0.0","ICD":{"library_path":"libGLX_nvidia.so.0","api_version":"1.3"}}'
    sh(f"{SUDO}mkdir -p /usr/share/glvnd/egl_vendor.d /usr/share/vulkan/icd.d")
    sh(f"echo '{egl}' | {SUDO}tee /usr/share/glvnd/egl_vendor.d/10_nvidia.json", quiet=True)
    sh(f"echo '{vk}' | {SUDO}tee /usr/share/vulkan/icd.d/nvidia_icd.json", quiet=True)
    sh(f"{SUDO}ldconfig")
    sh("vulkaninfo --summary 2>&1 | grep -iE 'deviceName|driverName' | head", check=False)
    check = gpu_check()
    best = check["best"]
    if best:
        print(f"\nspeed vs laptop: {LAPTOP_MS_PER_FRAME / best['msPerFrame']:.1f}x")
        print("REAL GPU" if best["isGpu"] else "Still SOFTWARE - this platform can't give Chrome the GPU. Use a rented GPU (RunPod / Vast / EC2 g4dn).")
"""),
md("## 6. Render the full video"),
code(r"""
if not best:
    raise SystemExit("No working renderer - see step 4 output.")
conc = min(4, os.cpu_count() or 2) if best["isGpu"] else (os.cpu_count() or 2)
out_file = f"{WORK}/out/{OUTPUT_NAME}"
cmd = (f"cd {WORK} && npx remotion render {COMPOSITION} {out_file} --gl={best['gl']} --chrome-mode={best['chromeMode']} "
       f"--concurrency={conc} --scale={SCALE} --codec=h264 --crf=18 --x264-preset=veryfast "
       f"--audio-codec=aac --audio-bitrate=192k --log=error")
print(f"renderer: {best['renderer']}\nconcurrency: {conc}")
t0 = time.time()
sh(cmd)
elapsed = time.time() - t0
print(f"\nrendered in {elapsed / 60:.1f} min ({elapsed:.0f}s)")
"""),
md("## 7. Verify and save"),
code(r"""
sh(f"cd {WORK} && npx remotion ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames:format=duration -of compact {out_file}")
final = os.path.join(OUT_DIR, OUTPUT_NAME)
shutil.copy(out_file, final)
shutil.copy(f"{WORK}/out/gpu_check.json", os.path.join(OUT_DIR, "gpu_check.json"))
print("saved:", final, f"({os.path.getsize(final) / 1e6:.1f} MB)")
if ON_COLAB:
    if USE_DRIVE:
        os.makedirs("/content/drive/MyDrive/blocky3d_renders", exist_ok=True)
        shutil.copy(final, "/content/drive/MyDrive/blocky3d_renders/")
        print("also copied to Drive: MyDrive/blocky3d_renders/")
    from google.colab import files
    files.download(final)
elif ON_KAGGLE:
    print("Download it from the notebook's Output panel (/kaggle/working).")
"""),
]

nb = {
    "cells": cells,
    "metadata": {
        "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
        "language_info": {"name": "python"},
        "accelerator": "GPU",
    },
    "nbformat": 4,
    "nbformat_minor": 5,
}
# nbformat wants source as a list of lines
for i, c in enumerate(nb["cells"]):
    c["id"] = f"cell-{i:02d}"
    c["source"] = [l + "\n" for l in c["source"].split("\n")]
    c["source"][-1] = c["source"][-1].rstrip("\n")
OUT.write_text(json.dumps(nb, indent=1), encoding="utf-8")
print(OUT)
