# study-140: an original 140 bpm piece in F minor, written from code so every stem is ours (no samples, no library).
# python3 sound/gen/study-140.py <out dir>  → Kick Clap Hats 808 Pad Lead FX .wav + mix.wav (48 kHz, 24-bit). 12 bars, drop at bar 5 (6.857 s).
import numpy as np, subprocess, sys, os
SR = 48000; BPM = 140; BEAT = 60 / BPM; BAR = BEAT * 4
BARS = 12; DUR = BARS * BAR + 2.0
N = int(DUR * SR); t_all = np.arange(N) / SR
rng = np.random.default_rng(7)
out = sys.argv[1]; os.makedirs(out, exist_ok=True)

def at(bar, beat=0.0): return (bar * 4 + beat) * BEAT
def note(m): return 440 * 2 ** ((m - 69) / 12)
def env_exp(n, tau): return np.exp(-np.arange(n) / SR / tau)
def put(buf, start, sig, gain=1.0):
    i = int(start * SR); j = min(N, i + len(sig))
    if j > i: buf[i:j] += sig[: j - i] * gain
def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR); y = np.empty_like(x); z = 0.0
    for i in range(len(x)): z = (1 - a) * x[i] + a * z; y[i] = z
    return y
def hp(x, fc): return x - onepole_lp(x, fc)
def reverb(x, secs=1.6, mix=0.25, seed=1):
    n = int(secs * SR); r = np.random.default_rng(seed)
    ir = r.standard_normal(n) * np.exp(-np.arange(n) / SR / (secs / 6.0))
    ir = onepole_lp(ir, 6000); ir /= np.sqrt((ir ** 2).sum())
    L = len(x) + n; F = 1 << (L - 1).bit_length()
    wet = np.fft.irfft(np.fft.rfft(x, F) * np.fft.rfft(ir, F), F)[: len(x)]
    return x * (1 - mix) + wet * mix

DROP = 4  # bars 0-3: the 808 alone, then hats; the drop at bar 4
kick = np.zeros(N); clap = np.zeros(N); hats = np.zeros(N); b808 = np.zeros(N); pad = np.zeros((N, 2)); lead = np.zeros(N); fx = np.zeros(N)

# Kick: a short sine sweep with a click
def kick_hit():
    n = int(0.42 * SR); tt = np.arange(n) / SR
    f = 48 + 110 * np.exp(-tt / 0.03); ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) * np.exp(-tt / 0.16) + 0.25 * rng.standard_normal(n) * np.exp(-tt / 0.003)
    return np.tanh(1.6 * s)
K = kick_hit()
kick_pat = [0, 1.75, 2.5]  # beats in a bar
for b in range(DROP, BARS):
    for k in kick_pat: put(kick, at(b, k), K, 0.9)

# Clap: three noise bursts and a tail, on 3 (half-time)
def clap_hit():
    n = int(0.5 * SR); s = np.zeros(n)
    for d in (0, 0.011, 0.022):
        i = int(d * SR); m = n - i; s[i:] += rng.standard_normal(m) * np.exp(-np.arange(m) / SR / (0.008 if d < 0.02 else 0.12))
    s = hp(onepole_lp(s, 5200), 700)
    return s / np.abs(s).max()
C = clap_hit()
for b in range(DROP, BARS): put(clap, at(b, 2), C, 0.55)
clap = reverb(clap, 1.4, 0.3, 3)

# Hats: closed, 1/8 with rolls at the end of every second bar
def hat(dec=0.035):
    n = int(0.12 * SR); s = rng.standard_normal(n) * np.exp(-np.arange(n) / SR / dec)
    return hp(s, 7000) * 0.9
H = hat(); Hs = hat(0.018)
for b in range(2, BARS):
    for k in np.arange(0, 4, 0.5): put(hats, at(b, k), H, 0.16 if k % 1 == 0 else 0.1)
    if b >= DROP and b % 2 == 1:
        for k in np.arange(3, 4, 1 / 6): put(hats, at(b, k), Hs, 0.1 + 0.06 * (k - 3))
    if b >= DROP and b % 2 == 0:
        for k in (1.25, 1.375): put(hats, at(b, k), Hs, 0.09)

# 808: sine with drive and glides, F minor. (bar, beat, length beats, midi, glide-from)
F1, Ab1, C2, Db2, Eb1 = 29, 32, 36, 37, 27
pat = [(0, 0, 2.5, F1, None), (0, 2.75, 1.25, F1, None), (1, 0, 1.5, Ab1, None), (1, 1.75, 2.25, F1, Ab1),
       (2, 0, 2.5, F1, None), (2, 2.75, 1.0, C2, None), (3, 0, 1.5, Db2, None), (3, 1.75, 1.5, C2, None), (3, 3.5, 0.5, F1, C2)]
def b808_note(beats, m, frm):
    n = int(beats * BEAT * SR + 0.06 * SR); tt = np.arange(n) / SR
    f = np.full(n, note(m + 12))
    if frm is not None: f = note(m + 12) + (note(frm + 12) - note(m + 12)) * np.exp(-tt / 0.07)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR)
    e = np.minimum(1, tt / 0.004) * np.exp(-tt / 1.6)
    rel = int(0.05 * SR); e[-rel:] *= np.linspace(1, 0, rel)
    return np.tanh(2.2 * s * e) * 0.85
for rep in range(BARS // 4):
    for (b, k, ln, m, frm) in pat: put(b808, at(rep * 4 + b, k), b808_note(ln, m, frm))

# Pad: detuned saws on Fm9 / Dbmaj7, filtered, stereo
def saw(f, n, ph=0.0): return 2 * ((f * np.arange(n) / SR + ph) % 1) - 1
chords = [[53, 56, 60, 63, 67], [49, 53, 56, 60, 65]]
for b in range(BARS):
    ch = chords[(b // 2) % 2]; n = int(BAR * SR); s = np.zeros((n, 2))
    for m in ch:
        for d, side in ((-0.09, 0), (0.09, 1), (0.0, 0), (0.0, 1)):
            s[:, side] += saw(note(m) * 2 ** (d / 12), n, rng.random())
    tt = np.arange(n) / SR; e = np.minimum(1, tt / 0.25) * np.minimum(1, (BAR - tt) / 0.15)
    s *= e[:, None] / 10
    pad[int(at(b) * SR): int(at(b) * SR) + n] += s
pad[:, 0] = onepole_lp(pad[:, 0], 1400); pad[:, 1] = onepole_lp(pad[:, 1], 1400)
pad[:, 0] = reverb(pad[:, 0], 2.4, 0.35, 5); pad[:, 1] = reverb(pad[:, 1], 2.4, 0.35, 6)

# Lead: FM bell motif in the drop
def bell(m, beats):
    n = int(beats * BEAT * SR + 0.8 * SR); tt = np.arange(n) / SR; f = note(m)
    mod = np.sin(2 * np.pi * f * 3.5 * tt) * 2.2 * np.exp(-tt / 0.25)
    return np.sin(2 * np.pi * f * tt + mod) * np.exp(-tt / 0.55)
motif = [(0, 72), (0.75, 75), (1.5, 79), (2.5, 77), (3.0, 75), (3.5, 72)]
for b in range(DROP, BARS):
    if b % 2 == 0:
        for k, m in motif: put(lead, at(b, k), bell(m, 0.75), 0.22)
lead = reverb(lead, 1.8, 0.35, 9)

# FX: a riser into the drop and a downlifter on it
n = int(2 * BAR * SR); tt = np.arange(n) / SR; ns = rng.standard_normal(n)
ris = np.concatenate([np.zeros(0)])
riser = hp(ns, 2000) * (tt / tt[-1]) ** 2 * 0.18
put(fx, at(DROP - 2), riser)
put(fx, at(DROP), hp(rng.standard_normal(int(1.2 * SR)), 300) * env_exp(int(1.2 * SR), 0.3) * 0.25)
# a beat of air before the drop: everything but the fx stops on bar 4 beat 4
gap0, gap1 = int(at(DROP - 1, 3) * SR), int(at(DROP) * SR)
for buf in (hats, b808): buf[gap0:gap1] *= np.linspace(1, 0, gap1 - gap0) ** 4

# Sidechain the pad and lead to the kick
side = np.ones(N)
for b in range(DROP, BARS):
    for k in kick_pat:
        i = int(at(b, k) * SR); m = min(N - i, int(0.3 * SR))
        side[i:i + m] = np.minimum(side[i:i + m], 1 - 0.55 * np.exp(-np.arange(m) / SR / 0.09))
pad *= side[:, None]; lead *= side

stems = {"Kick": kick, "Clap": clap, "Hats": hats, "808": b808, "Pad": pad, "Lead": lead, "FX": fx}
def st(x): return x if x.ndim == 2 else np.stack([x, x], 1)
mix = sum(st(v) for v in stems.values())
peak = np.abs(mix).max(); g = 0.89 / peak
for k, v in stems.items():
    d = (st(v) * g).astype(np.float32)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "pcm_s24le", f"{out}/{k}.wav"], input=d.tobytes(), check=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "pcm_s24le", f"{out}/mix.wav"], input=(mix * g).astype(np.float32).tobytes(), check=True)
print("bars", BARS, "dur", round(DUR, 2), "drop at", round(at(DROP), 3))
