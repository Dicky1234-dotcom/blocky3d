"""Synthesize a 15 s, 120 BPM test beat so the 3D scene has something to sync to.

Beat grid: one beat = 0.5 s (30 frames @ 60 fps). Sections match src/timeline.ts:
  0.0 - 9.5  groove (kick every beat, snare on 2 & 4, offbeat hats, pad + bass)
  9.5 - 11.0 build  (no kick, accelerating snare roll, noise riser)
  11.0       IMPACT (sub drop + crash)  <- "TONIGHT" slam
  11.0 - 15  full groove again
Writes public/beat_raw.wav; ffmpeg then loudness-normalises it to -14 LUFS -> public/beat.wav.
"""
import os
import shutil
import subprocess
import wave
from pathlib import Path

import numpy as np

SR = 48000
DUR = 15.0
BEAT = 0.5
BUILD_START, IMPACT = 9.5, 11.0
rng = np.random.default_rng(7)
n = int(SR * DUR)
t = np.arange(n) / SR
mix = np.zeros(n)


def add(start, sig):
    i = int(start * SR)
    if i >= n:
        return
    j = min(n, i + len(sig))
    mix[i:j] += sig[: j - i]


def kick(gain=1.0):
    tt = np.arange(int(0.45 * SR)) / SR
    phase = 2 * np.pi * (45 * tt + (120 / 30) * (1 - np.exp(-30 * tt)))
    return gain * np.sin(phase) * np.exp(-7 * tt)


def snare(gain=0.5):
    tt = np.arange(int(0.3 * SR)) / SR
    noise = rng.uniform(-1, 1, len(tt)) * np.exp(-16 * tt)
    body = np.sin(2 * np.pi * 190 * tt) * np.exp(-28 * tt)
    return gain * (0.7 * noise + 0.5 * body)


def hat(gain=0.12):
    tt = np.arange(int(0.08 * SR)) / SR
    noise = rng.uniform(-1, 1, len(tt))
    noise = np.diff(noise, prepend=0)  # crude high-pass
    return gain * noise * np.exp(-60 * tt)


def crash(gain=0.35):
    tt = np.arange(int(2.5 * SR)) / SR
    noise = np.diff(rng.uniform(-1, 1, len(tt)), prepend=0)
    return gain * noise * np.exp(-1.6 * tt)


def sub_drop(gain=0.9):
    tt = np.arange(int(1.6 * SR)) / SR
    freq = 30 + 60 * np.exp(-3 * tt)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    return gain * np.sin(phase) * np.exp(-1.8 * tt)


in_build = lambda x: BUILD_START <= x < IMPACT

# Drums
b = 0.0
while b < DUR:
    if not in_build(b):
        add(b, kick(1.1 if b >= IMPACT else 1.0))
        if round(b / BEAT) % 2 == 1:
            add(b, snare())
        add(b + BEAT / 2, hat())
        if b >= IMPACT:  # busier second half
            add(b + BEAT * 0.75, kick(0.55))
            add(b + BEAT / 4, hat(0.07))
    b += BEAT

# Build: snare roll that doubles in speed, plus rising filtered noise
x, step = BUILD_START, BEAT / 2
while x < IMPACT - 1e-6:
    prog = (x - BUILD_START) / (IMPACT - BUILD_START)
    add(x, snare(0.25 + 0.35 * prog))
    if x >= BUILD_START + 0.5:
        step = BEAT / 4
    if x >= BUILD_START + 1.0:
        step = BEAT / 8
    x += step
rl = int((IMPACT - BUILD_START) * SR)
riser = np.diff(rng.uniform(-1, 1, rl), prepend=0) * np.linspace(0, 0.3, rl) ** 1.5
add(BUILD_START, riser)

# Impact
add(IMPACT, sub_drop())
add(IMPACT, crash())

# Pad + bass: Am - F - C - G, one chord per 2 s (4 beats)
chords = [
    (110.00, [220.00, 261.63, 329.63]),
    (87.31, [174.61, 220.00, 261.63]),
    (130.81, [196.00, 261.63, 329.63]),
    (98.00, [196.00, 246.94, 293.66]),
]
pad = np.zeros(n)
bass = np.zeros(n)
for k in range(int(np.ceil(DUR / 2))):
    root, notes = chords[k % 4]
    i0, i1 = int(k * 2 * SR), min(n, int((k + 1) * 2 * SR))
    tt = t[i0:i1] - k * 2
    env = np.minimum(1, tt / 0.08) * np.minimum(1, (2 - tt) / 0.1)
    for f in notes:
        pad[i0:i1] += 0.045 * env * (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(2 * np.pi * 2.003 * f * tt))
    # bass pulses on 8ths, sidechain-ish ducking after each beat
    duck = 0.35 + 0.65 * np.minimum(1, np.mod(tt, BEAT) / 0.18)
    bass[i0:i1] += 0.22 * env * duck * np.tanh(3 * np.sin(2 * np.pi * root * tt))
build_mask = (t >= BUILD_START) & (t < IMPACT)
pad[build_mask] *= np.linspace(1, 0.4, build_mask.sum())
bass[build_mask] = 0
mix += pad + bass

# Fade out the last 0.3 s, soft clip, stereo widen the pad slightly
fade = np.ones(n)
fade[-int(0.3 * SR):] = np.linspace(1, 0, int(0.3 * SR))
mix = np.tanh(mix * 0.9) * fade
left = mix + 0.15 * pad * fade
right = mix - 0.15 * pad * fade
stereo = np.stack([left, right], axis=1)
stereo /= np.abs(stereo).max() * 1.05

root = Path(__file__).resolve().parent.parent
raw = root / "public" / "beat_raw.wav"
raw.parent.mkdir(parents=True, exist_ok=True)  # public/ is not in git (its .wav files are ignored)
with wave.open(str(raw), "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((stereo * 32767).astype("<i2").tobytes())

out = root / "public" / "beat.wav"
# System ffmpeg if present, otherwise the one bundled with Remotion (CI runners may not have ffmpeg).
ffmpeg = ["ffmpeg"] if shutil.which("ffmpeg") else ["npx", "remotion", "ffmpeg"]
subprocess.run(
    ffmpeg + ["-y", "-loglevel", "error", "-i", str(raw),
              "-af", "loudnorm=I=-14:LRA=7:tp=-1.0", "-ar", "48000", str(out)],
    check=True, cwd=root, shell=(os.name == "nt" and ffmpeg[0] == "npx"),
)
raw.unlink()
print(f"wrote {out}")
