"""Analyze a song so the edit can be driven by the real music.

    python scripts/analyze_audio.py public/beat.wav public/analysis.json

Outputs JSON with: duration, bpm, beats (seconds), downbeats, kicks, snares, hats (onset times),
drop (time of the biggest energy jump, snapped to a beat), buildStart (where the low end drops out
before the drop, or null), and a coarse loudness curve (10 Hz) for driving intensity.

Pure numpy: spectral-flux onsets per frequency band, autocorrelation tempo, and dynamic-programming
beat tracking (Ellis 2007).
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 22050
N_FFT = 1024
HOP = 256
FPS = SR / HOP  # onset-envelope frames per second (~86)


def load(path):
    ffmpeg = ["ffmpeg"] if shutil.which("ffmpeg") else ["npx", "remotion", "ffmpeg"]
    raw = subprocess.run(
        ffmpeg + ["-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        check=True, capture_output=True, cwd=Path(__file__).resolve().parent.parent,
        shell=(os.name == "nt" and ffmpeg[0] == "npx"),
    ).stdout
    return np.frombuffer(raw, dtype="<f4").astype(np.float64)


def stft_mag(y):
    pad = np.pad(y, (N_FFT // 2, N_FFT // 2))
    n = 1 + (len(pad) - N_FFT) // HOP
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(n)[:, None]
    frames = pad[idx] * np.hanning(N_FFT)[None, :]
    return np.abs(np.fft.rfft(frames, axis=1))  # (frames, bins)


def band_flux(mag, lo, hi):
    freqs = np.fft.rfftfreq(N_FFT, 1 / SR)
    sel = (freqs >= lo) & (freqs < hi)
    logm = np.log1p(100 * mag[:, sel])
    flux = np.maximum(0, np.diff(logm, axis=0, prepend=logm[:1])).sum(axis=1)
    return flux / (flux.max() + 1e-9)


def band_flux_lin(mag, lo, hi):
    """Linear-magnitude flux: dominated by where the energy really is (log flux inflates faint noise)."""
    freqs = np.fft.rfftfreq(N_FFT, 1 / SR)
    sel = (freqs >= lo) & (freqs < hi)
    m = mag[:, sel]
    flux = np.maximum(0, np.diff(m, axis=0, prepend=m[:1])).sum(axis=1)
    return flux / (flux.max() + 1e-9)


def band_energy(mag, lo, hi):
    freqs = np.fft.rfftfreq(N_FFT, 1 / SR)
    sel = (freqs >= lo) & (freqs < hi)
    return (mag[:, sel] ** 2).sum(axis=1)


def smooth(x, win):
    if win <= 1:
        return x
    k = np.hanning(win)
    return np.convolve(x, k / k.sum(), mode="same")


def peaks(env, min_gap_s=0.07, thresh=0.15):
    """Local maxima above an adaptive threshold."""
    gap = max(1, int(min_gap_s * FPS))
    local = env - smooth(env, int(0.5 * FPS)) * 0.8
    out = []
    for i in range(1, len(env) - 1):
        if local[i] > thresh and env[i] >= env[i - 1] and env[i] >= env[i + 1]:
            if out and i - out[-1] < gap:
                if env[i] > env[out[-1]]:
                    out[-1] = i
                continue
            out.append(i)
    return np.array(out, dtype=int)


def tempo(onset):
    o = onset - onset.mean()
    ac = np.correlate(o, o, mode="full")[len(o) - 1:]
    bpms = np.arange(70, 181, 0.5)
    lags = 60 * FPS / bpms
    score = np.interp(lags, np.arange(len(ac)), ac)
    # include the double-tempo lag so 60/120 confusions resolve toward the stronger pulse
    score += 0.5 * np.interp(lags * 2, np.arange(len(ac)), ac)
    prior = np.exp(-0.5 * (np.log2(bpms / 120) / 0.9) ** 2)
    return float(bpms[np.argmax(score * prior)])


def track_beats(onset, bpm, tightness=100.0):
    period = 60 * FPS / bpm
    n = len(onset)
    score = onset.copy()
    back = np.full(n, -1)
    lo, hi = int(round(period / 2)), int(round(period * 2))
    for i in range(n):
        start, end = max(0, i - hi), i - lo
        if end <= start:
            continue
        prev = np.arange(start, end)
        pen = -tightness * np.log((i - prev) / period) ** 2
        cand = score[prev] + pen
        j = np.argmax(cand)
        if cand[j] > 0:
            score[i] += cand[j]
            back[i] = prev[j]
    # end on the best-scoring frame in the last period
    i = int(np.argmax(score[max(0, n - int(period)):]) + max(0, n - int(period)))
    beats = []
    while i >= 0:
        beats.append(i)
        i = back[i]
    return np.array(beats[::-1])


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else "public/beat.wav")
    dst = Path(sys.argv[2] if len(sys.argv) > 2 else "public/analysis.json")
    y = load(src)
    duration = len(y) / SR
    mag = stft_mag(y)

    kick_f = band_flux(mag, 30, 150)
    snare_f = band_flux(mag, 150, 4000)
    hat_f = band_flux(mag, 6000, 11000)
    onset = smooth(0.5 * kick_f + 0.35 * snare_f + 0.15 * hat_f, 3)

    bpm = tempo(onset)
    beat_frames = track_beats(onset / (onset.std() + 1e-9), bpm)
    beats = beat_frames / FPS
    # extend the grid to cover the whole song at the tracked tempo (useful for silent intros/outros)
    period = 60 / bpm
    while len(beats) and beats[0] - period > -1e-6:
        beats = np.insert(beats, 0, beats[0] - period)
    while len(beats) and beats[-1] + period < duration:
        beats = np.append(beats, beats[-1] + period)

    # Kicks/snares from linear-magnitude flux in narrow bands; hats from log flux (they are quiet).
    kick_lin = band_flux_lin(mag, 30, 120)
    snare_lin = band_flux_lin(mag, 1000, 5000)
    hat_lin = band_flux_lin(mag, 7000, 11000)
    snare_only = np.maximum(0, snare_lin - 0.5 * hat_lin)
    kicks = peaks(kick_lin, 0.1, 0.12) / FPS
    snares = peaks(snare_only / (snare_only.max() + 1e-9), 0.08, 0.12) / FPS
    hats = peaks(hat_f, 0.05, 0.12) / FPS

    # downbeats: the beat phase (of 4) with the most kick energy
    def strength(t):
        return kick_f[min(len(kick_f) - 1, int(round(t * FPS)))]
    phase = max(range(4), key=lambda p: sum(strength(b) for b in beats[p::4]))
    downbeats = beats[phase::4]

    # drop: biggest rise in smoothed low-end energy (after the first 15% of the song)
    low = smooth(band_energy(mag, 20, 150), int(0.25 * FPS))
    w = int(1.0 * FPS)
    rise = np.zeros_like(low)
    back_w = int(1.5 * FPS)
    for i in range(max(w, back_w), len(low) - w):
        rise[i] = low[i:i + w].mean() - low[i - back_w:i].mean()
    start = int(0.15 * len(low))
    drop_i = start + int(np.argmax(rise[start:]))
    drop = float(beats[np.argmin(np.abs(beats - drop_i / FPS))])
    # build: the kick-free stretch right before the drop (at least one beat long)
    before = kicks[kicks < drop - 0.05]
    gap_start = float(before[-1]) if len(before) else 0.0
    build_start = None
    if drop - gap_start > 1.2 * period:
        build_start = float(beats[np.argmin(np.abs(beats - (gap_start + period / 2)))])

    rms = np.sqrt(smooth(y ** 2, int(0.1 * SR)))[:: SR // 10]
    loud = (rms / (rms.max() + 1e-9)).round(3)

    r = lambda a: [round(float(x), 4) for x in a]
    out = {
        "source": src.name, "duration": round(duration, 4), "bpm": bpm,
        "beats": r(beats), "downbeats": r(downbeats),
        "kicks": r(kicks), "snares": r(snares), "hats": r(hats),
        "drop": round(drop, 4), "buildStart": build_start, "loudness10hz": loud.tolist(),
    }
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps(out))
    print(f"{src.name}: {duration:.2f}s  {bpm} BPM  {len(beats)} beats  {len(kicks)} kicks  "
          f"{len(snares)} snares  {len(hats)} hats  drop={drop:.2f}s  build={build_start}")


if __name__ == "__main__":
    main()
