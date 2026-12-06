"""The reel voice.

A profile (voice/profiles/<name>.json) is three layers:
  base       which voice speaks: a weighted blend of Kokoro voices, and the pace
  macros     six sliders, 0..1 (depth -1..1): robot, depth, metal, grit, width, space
  advanced   the raw knobs the macros drive (carrier pitch, bands, chord, sibilance...)

render(text, profile) -> wav (48 kHz stereo, loudness-normalised) + word timings + duration.
The dry speech is cached on (text, base) and the processed take on (text, whole profile), so moving
a slider only re-runs the effects chain, never the speech model.

  uv run engine.py say "How to make audio-reactive visuals." --profile profiles/unit-01.json --out take.wav
  uv run engine.py batch lines.json --profile profiles/unit-01.json --outdir ../reels/x/voice
  uv run engine.py check take.wav --text "..."        (intelligibility: word error rate of a transcript)
  uv run engine.py serve --port 7811                  (the Voice Lab API, model kept loaded)
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import sys
import threading
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / "cache"
PROFILES = ROOT / "profiles"
SR = 48000
TTS_SR = 24000
ENGINE_VERSION = "3"

KOKORO_VOICES = [
    "af_heart", "af_alloy", "af_aoede", "af_bella", "af_jessica", "af_kore", "af_nicole", "af_nova", "af_river",
    "af_sarah", "af_sky", "am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam", "am_michael", "am_onyx",
    "am_puck", "am_santa", "bf_alice", "bf_emma", "bf_isabella", "bf_lily", "bm_daniel", "bm_fable", "bm_george",
    "bm_lewis",
]

DEFAULT_PROFILE = {
    "name": "unit-01",
    "engine": "kokoro",
    "base": {"blend": [["am_michael", 0.6], ["am_onyx", 0.4]], "pace": 1.0},
    "macros": {"robot": 0.55, "depth": 0.15, "metal": 0.25, "grit": 0.12, "width": 0.3, "space": 0.12},
    "advanced": {"carrierHz": 98.0, "bands": 32, "chord": False, "formant": 0.0, "sibilance": 0.65},
    "loudness": -16.0,
}

# ----------------------------------------------------------------------------------------------------------------------
# Script markup inside one line: *hit*  ~strike~  ^stutter  | short pause  || long pause
# The voice only cares about pauses and stutters; hits and strikes are for the picture.

PAUSE = {"|": 0.3, "||": 0.6}


@dataclass
class Segment:
    text: str
    pause_after: float


def segments(line: str) -> list[Segment]:
    """Split a line at pause marks; strip the visual markup the voice should not read."""
    clean = re.sub(r"[*~]", "", line)
    parts = re.split(r"(\|\||\|)", clean)
    out: list[Segment] = []
    for i in range(0, len(parts), 2):
        text = parts[i].strip()
        mark = parts[i + 1] if i + 1 < len(parts) else ""
        if text:
            out.append(Segment(text.replace("^", ""), PAUSE.get(mark, 0.0)))
        elif out and mark:
            out[-1].pause_after += PAUSE[mark]
    return out


def stutter_words(line: str) -> set[str]:
    return {w.lower().strip(".,!?;:") for w in re.findall(r"\^([\w'-]+)", line)}


# ----------------------------------------------------------------------------------------------------------------------
# Speech (Kokoro, local CPU)

_pipeline = None
_lock = threading.Lock()


def pipeline():
    global _pipeline
    if _pipeline is None:
        from kokoro import KPipeline

        _pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
    return _pipeline


def blended_voice(blend):
    import torch

    p = pipeline()
    total = sum(max(0.0, float(w)) for _, w in blend) or 1.0
    acc = None
    for name, w in blend:
        if name not in KOKORO_VOICES or float(w) <= 0:
            continue
        v = p.load_voice(name) * (float(w) / total)
        acc = v if acc is None else acc + v
    if acc is None:
        acc = p.load_voice("am_michael")
    return acc.to(torch.float32)


def speak(line: str, base: dict) -> tuple[np.ndarray, list[dict]]:
    """Dry speech at 24 kHz mono and its word timings (seconds)."""
    p = pipeline()
    voice = blended_voice(base.get("blend", DEFAULT_PROFILE["base"]["blend"]))
    pace = float(base.get("pace", 1.0))
    audio: list[np.ndarray] = []
    words: list[dict] = []
    t = 0.0
    for seg in segments(line):
        for result in p(seg.text, voice=voice, speed=pace, split_pattern=None):
            chunk = result.audio.detach().cpu().numpy().astype(np.float32) if result.audio is not None else np.zeros(0, np.float32)
            toks = [tok for tok in result.tokens or [] if tok.start_ts is not None and tok.end_ts is not None and re.search(r"\w", (tok.text or "").strip())]
            # Kokoro pads every phrase with silence: keep a breath either side, so a pause is the pause written
            head = 0.0
            tail = len(chunk) / TTS_SR
            if toks:
                head = max(0.0, float(toks[0].start_ts) - 0.05)
                tail = min(tail, float(toks[-1].end_ts) + 0.12)
                # the last word's timestamp runs on into the padding: end where the sound stops (-36 dB) + a breath
                win = int(0.01 * TTS_SR)
                if len(chunk) > win:
                    rms = np.sqrt(np.convolve(chunk.astype(np.float64) ** 2, np.ones(win) / win, mode="same"))
                    loud = np.nonzero(rms > rms.max() * 0.016)[0]
                    if len(loud):
                        tail = max(head + 0.1, min(tail, loud[-1] / TTS_SR + 0.07))
                chunk = chunk[int(head * TTS_SR):int(tail * TTS_SR)].copy()
                fade = min(len(chunk) // 4, int(0.008 * TTS_SR))
                if fade:
                    chunk[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
                    chunk[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
            for tok in toks:
                end = min(float(tok.end_ts), tail)
                words.append({"text": tok.text.strip(), "start": round(t + float(tok.start_ts) - head, 3), "end": round(t + end - head, 3)})
            audio.append(chunk)
            t += len(chunk) / TTS_SR
        if seg.pause_after:
            audio.append(np.zeros(int(seg.pause_after * TTS_SR), np.float32))
            t += seg.pause_after
    pcm = np.concatenate(audio) if audio else np.zeros(int(0.2 * TTS_SR), np.float32)
    return pcm, words


def apply_stutter(pcm: np.ndarray, sr: int, words: list[dict], targets: set[str]) -> tuple[np.ndarray, list[dict]]:
    """'au-au-audio': the first slice of each target word, twice, before the word. Later words shift."""
    if not targets:
        return pcm, words
    out_parts, cursor, shift, new_words = [], 0, 0.0, []
    for w in words:
        start = int(w["start"] * sr)
        if w["text"].lower().strip(".,!?;:") in targets:
            dur = max(0.05, min(0.11, (w["end"] - w["start"]) / 3))
            n = int(dur * sr)
            piece = pcm[start:start + n].copy()
            fade = min(len(piece), int(0.004 * sr))
            if fade:
                piece[-fade:] *= np.linspace(1, 0, fade)
            gap = np.zeros(int(0.035 * sr), np.float32)
            out_parts.append(pcm[cursor:start])
            out_parts.extend([piece, gap, piece, gap])
            cursor = start
            added = 2 * (len(piece) + len(gap)) / sr
            new_words.append({**w, "start": round(w["start"] + shift, 3), "end": round(w["end"] + shift + added, 3), "stutter": True})
            shift += added
        else:
            new_words.append({**w, "start": round(w["start"] + shift, 3), "end": round(w["end"] + shift, 3)})
    out_parts.append(pcm[cursor:])
    return np.concatenate(out_parts).astype(np.float32), new_words


# ----------------------------------------------------------------------------------------------------------------------
# Character chain (deterministic: same input, same samples)


def macros_to_params(profile: dict) -> dict:
    m = {**DEFAULT_PROFILE["macros"], **profile.get("macros", {})}
    a = {**DEFAULT_PROFILE["advanced"], **profile.get("advanced", {})}
    robot, depth, metal = float(m["robot"]), float(m["depth"]), float(m["metal"])
    grit, width, space = float(m["grit"]), float(m["width"]), float(m["space"])
    return {
        "pitch_semitones": -3.0 * depth,
        "vocoder_mix": robot,
        "carrier_hz": float(a["carrierHz"]) * (2 ** (-0.5 * depth)),
        "bands": int(a["bands"]),
        "chord": bool(a["chord"]),
        "formant": float(a["formant"]) - 0.25 * depth,
        "sibilance": float(a["sibilance"]) * robot,
        "ring_mix": 0.3 * metal,
        "ring_hz": 55.0 + 60.0 * metal,
        "comb_feedback": 0.55 * metal,
        "comb_ms": 3.2,
        "crush_bits": 16 - 9 * grit,
        "crush_hold": 1 + int(round(3 * grit)),
        "crush_mix": 0.7 * grit,
        "double_mix": 0.55 * width,
        "double_cents": 7 + 7 * width,
        "reverb_wet": 0.22 * space,
        "reverb_room": 0.12 + 0.4 * space,
    }


def carrier(n: int, sr: int, f0: float, chord: bool) -> np.ndarray:
    """Band-limited pulse train (flat harmonics) at f0, optionally with a fifth and an octave."""
    t = np.arange(n) / sr
    out = np.zeros(n, np.float64)
    for ratio, gain in ([(1.0, 1.0), (1.5, 0.6), (2.0, 0.5)] if chord else [(1.0, 1.0)]):
        f = f0 * ratio
        k_max = int((sr * 0.45) // f)
        phase = 2 * np.pi * f * t
        for k in range(1, k_max + 1):
            out += gain * np.cos(k * phase)
    return (out / (np.max(np.abs(out)) + 1e-9)).astype(np.float32)


def vocode(x: np.ndarray, sr: int, p: dict) -> np.ndarray:
    """STFT channel vocoder: the voice's spectral envelope (per log-spaced band, formant-shiftable) imposed on a
    pitched carrier. Unvoiced consonants pass through from the dry voice above 4.5 kHz so words stay readable."""
    nper, nover = 1024, 768
    c = carrier(len(x), sr, p["carrier_hz"], p["chord"])
    f, _, V = signal.stft(x, sr, nperseg=nper, noverlap=nover)
    _, _, C = signal.stft(c, sr, nperseg=nper, noverlap=nover)
    bands = max(8, p["bands"])
    edges = np.geomspace(70, 11000, bands + 1)
    centers = np.sqrt(edges[:-1] * edges[1:])
    ev = np.zeros((bands, V.shape[1]))
    ec = np.zeros((bands, C.shape[1]))
    for b in range(bands):
        idx = (f >= edges[b]) & (f < edges[b + 1])
        if not idx.any():
            idx = np.argmin(np.abs(f - centers[b]))
            ev[b] = np.abs(V[idx])
            ec[b] = np.abs(C[idx])
        else:
            ev[b] = np.sqrt(np.mean(np.abs(V[idx]) ** 2, axis=0))
            ec[b] = np.sqrt(np.mean(np.abs(C[idx]) ** 2, axis=0))
    # Envelope follower: fast attack, slower release, per band (no zipper noise).
    hop_s = (nper - nover) / sr
    att, rel = math.exp(-hop_s / 0.004), math.exp(-hop_s / 0.045)
    for b in range(bands):
        y = ev[b]
        for i in range(1, len(y)):
            a = att if y[i] > y[i - 1] else rel
            y[i] = a * y[i - 1] + (1 - a) * y[i]
    log_c = np.log(centers)
    shift = 2.0 ** (-p["formant"])
    fb = np.clip(f, 1, None)
    gain = np.zeros(V.shape, np.float64)
    for i in range(V.shape[1]):
        env = np.interp(np.log(fb * shift), log_c, ev[:, i], left=0.0, right=0.0)
        norm = np.interp(np.log(fb), log_c, ec[:, i], left=1e-6, right=1e-6) + 1e-6
        gain[:, i] = env / norm
    _, y = signal.istft(C * gain, sr, nperseg=nper, noverlap=nover)
    y = y[: len(x)] if len(y) >= len(x) else np.pad(y, (0, len(x) - len(y)))
    sos = signal.butter(4, 4500, "highpass", fs=sr, output="sos")
    y = y + p["sibilance"] * signal.sosfilt(sos, x)
    rms_x, rms_y = np.sqrt(np.mean(x**2) + 1e-12), np.sqrt(np.mean(y**2) + 1e-12)
    return (y * (rms_x / rms_y)).astype(np.float32)


def character(dry24: np.ndarray, profile: dict) -> np.ndarray:
    """24 kHz dry mono in, 48 kHz processed stereo out (2, n)."""
    from pedalboard import Compressor, HighShelfFilter, HighpassFilter, Limiter, PeakFilter, Pedalboard, PitchShift, Reverb

    p = macros_to_params(profile)
    x = signal.resample_poly(dry24, 2, 1).astype(np.float32)
    x = Pedalboard([HighpassFilter(75)])(x, SR)
    if abs(p["pitch_semitones"]) > 0.01:
        x = Pedalboard([PitchShift(semitones=p["pitch_semitones"])])(x, SR)
    if p["vocoder_mix"] > 0.001:
        x = (1 - p["vocoder_mix"]) * x + p["vocoder_mix"] * vocode(x, SR, p)
    n = len(x)
    t = np.arange(n) / SR
    if p["ring_mix"] > 0.001:
        x = x * ((1 - p["ring_mix"]) + p["ring_mix"] * np.sin(2 * np.pi * p["ring_hz"] * t)).astype(np.float32)
    if p["comb_feedback"] > 0.001:
        d = int(p["comb_ms"] / 1000 * SR)
        a = np.zeros(d + 1)
        a[0], a[-1] = 1.0, -p["comb_feedback"]
        wet = signal.lfilter([1.0 - p["comb_feedback"]], a, x).astype(np.float32)
        x = 0.6 * x + 0.4 * wet
    if p["crush_mix"] > 0.001:
        q = 2 ** (p["crush_bits"] - 1)
        crushed = np.round(x * q) / q
        h = p["crush_hold"]
        if h > 1:
            crushed = np.repeat(crushed[::h], h)[:n]
        x = (1 - p["crush_mix"]) * x + p["crush_mix"] * crushed
    left = right = x
    if p["double_mix"] > 0.001:
        cents = p["double_cents"] / 100.0
        up = Pedalboard([PitchShift(semitones=cents)])(x, SR)
        down = Pedalboard([PitchShift(semitones=-cents)])(x, SR)
        up = np.pad(up, (int(0.012 * SR), 0))[:n]
        down = np.pad(down, (int(0.019 * SR), 0))[:n]
        left = x + p["double_mix"] * up
        right = x + p["double_mix"] * down
    stereo = np.stack([left, right]).astype(np.float32)
    board = Pedalboard([
        HighpassFilter(90),
        PeakFilter(cutoff_frequency_hz=320, gain_db=-2.0, q=0.9),
        PeakFilter(cutoff_frequency_hz=3200, gain_db=3.0, q=0.8),
        HighShelfFilter(cutoff_frequency_hz=9000, gain_db=1.5),
        Compressor(threshold_db=-20, ratio=3.5, attack_ms=4, release_ms=90),
        Reverb(room_size=p["reverb_room"], damping=0.6, wet_level=p["reverb_wet"], dry_level=1.0 - 0.5 * p["reverb_wet"], width=0.8),
        Limiter(threshold_db=-2.0, release_ms=60),
    ])
    out = board(stereo, SR)
    # The carrier's fundamental leaves rumble under 100 Hz that a phone cannot play and that eats headroom.
    sos = signal.butter(4, 100, "highpass", fs=SR, output="sos")
    return signal.sosfiltfilt(sos, out, axis=1).astype(np.float32)


def normalise(stereo: np.ndarray, target_lufs: float) -> tuple[np.ndarray, float, float]:
    import pyloudnorm

    meter = pyloudnorm.Meter(SR)
    loud = meter.integrated_loudness(stereo.T) if stereo.shape[1] > SR * 0.4 else -30.0
    if not np.isfinite(loud):
        loud = -60.0
    gain = 10 ** ((target_lufs - loud) / 20)
    out = stereo * gain
    peak = float(np.max(np.abs(signal.resample_poly(out, 4, 1, axis=1))) + 1e-12)
    ceiling = 10 ** (-1.0 / 20)
    if peak > ceiling:
        out *= ceiling / peak
    return out.astype(np.float32), float(loud), 20 * math.log10(min(peak, ceiling))


# ----------------------------------------------------------------------------------------------------------------------
# Cache + render


def key(*parts) -> str:
    return hashlib.sha1(json.dumps(parts, sort_keys=True).encode()).hexdigest()[:16]


def render(line: str, profile: dict, out: Path | None = None) -> dict:
    CACHE.mkdir(exist_ok=True)
    base = profile.get("base", DEFAULT_PROFILE["base"])
    dry_key = key(ENGINE_VERSION, "dry", line, base)
    dry_wav, dry_json = CACHE / f"dry-{dry_key}.wav", CACHE / f"dry-{dry_key}.json"
    with _lock:
        if dry_wav.exists() and dry_json.exists():
            pcm, _ = sf.read(dry_wav, dtype="float32")
            words = json.loads(dry_json.read_text())
        else:
            pcm, words = speak(line, base)
            pcm, words = apply_stutter(pcm, TTS_SR, words, stutter_words(line))
            sf.write(dry_wav, pcm, TTS_SR, subtype="FLOAT")
            dry_json.write_text(json.dumps(words))
    fx_key = key(ENGINE_VERSION, "take", line, {k: v for k, v in profile.items() if k != "name"})
    take = CACHE / f"take-{fx_key}.wav"
    meta_path = CACHE / f"take-{fx_key}.json"
    if take.exists() and meta_path.exists():
        meta = json.loads(meta_path.read_text())
    else:
        stereo = character(pcm, profile)
        stereo, loud_in, peak = normalise(stereo, float(profile.get("loudness", -16.0)))
        sf.write(take, stereo.T, SR, subtype="PCM_24")
        meta = {"duration": round(stereo.shape[1] / SR, 3), "words": words, "lufsBefore": round(loud_in, 1), "peakDb": round(peak, 2)}
        meta_path.write_text(json.dumps(meta))
    result = {"key": fx_key, "wav": str(take), **meta}
    if out:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(take.read_bytes())
        result["wav"] = str(out)
    return result


# ----------------------------------------------------------------------------------------------------------------------
# Intelligibility: transcribe the processed take, compare with the script (word error rate)

_asr = None


NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]


def norm_words(text: str) -> list[str]:
    text = re.sub(r"[*~^|]", " ", text.lower())
    words = re.findall(r"[a-z0-9']+", text.replace("-", " "))
    # a transcript writes "3" where the script says "three": the same word
    return [NUMBERS[int(w)] if w.isdigit() and int(w) <= 10 else w for w in words]


def wer(ref: list[str], hyp: list[str]) -> float:
    d = list(range(len(hyp) + 1))
    for i in range(1, len(ref) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(hyp) + 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (ref[i - 1] != hyp[j - 1]))
            prev, d[j] = d[j], cur
    return d[len(hyp)] / max(1, len(ref))


def check(wav: str, text: str) -> dict:
    global _asr
    from faster_whisper import WhisperModel

    if _asr is None:
        _asr = WhisperModel("base.en", device="cpu", compute_type="int8")
    # Decode ourselves (16 kHz mono float32): faster-whisper's own decoder depends on a PyAV API that moves.
    pcm, sr = sf.read(wav, dtype="float32", always_2d=True)
    mono = signal.resample_poly(pcm.mean(axis=1), 16000, sr).astype(np.float32)
    segs, _ = _asr.transcribe(mono, language="en", beam_size=5)
    heard = " ".join(s.text for s in segs).strip()
    return {"heard": heard, "wer": round(wer(norm_words(text), norm_words(heard)), 3)}


# ----------------------------------------------------------------------------------------------------------------------
# Voice Lab API


def load_profile(path_or_name: str) -> dict:
    p = Path(path_or_name)
    if not p.suffix:
        p = PROFILES / f"{path_or_name}.json"
    return {**DEFAULT_PROFILE, **json.loads(p.read_text())} if p.exists() else dict(DEFAULT_PROFILE)


class Handler(BaseHTTPRequestHandler):
    def _send(self, code: int, body, ctype="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def _json(self):
        n = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        if self.path == "/voices":
            return self._send(200, {"voices": KOKORO_VOICES})
        if self.path == "/profiles":
            return self._send(200, {"profiles": sorted(p.stem for p in PROFILES.glob("*.json"))})
        if self.path.startswith("/profiles/"):
            return self._send(200, load_profile(self.path.split("/", 2)[2]))
        if self.path.startswith("/audio/"):
            f = CACHE / Path(self.path).name
            if f.exists() and f.suffix == ".wav":
                return self._send(200, f.read_bytes(), "audio/wav")
        if self.path == "/health":
            return self._send(200, {"ok": True})
        self._send(404, {"error": "not found"})

    def do_PUT(self):
        if self.path.startswith("/profiles/"):
            name = re.sub(r"[^\w-]", "", self.path.split("/", 2)[2])
            body = self._json()
            body["name"] = name
            (PROFILES / f"{name}.json").write_text(json.dumps(body, indent=2) + "\n")
            return self._send(200, {"saved": name})
        self._send(404, {"error": "not found"})

    def do_POST(self):
        try:
            body = self._json()
            if self.path == "/render":
                r = render(body["text"], body.get("profile") or DEFAULT_PROFILE)
                return self._send(200, {**r, "url": f"/audio/{Path(r['wav']).name}"})
            if self.path == "/check":
                return self._send(200, check(str(CACHE / f"take-{body['key']}.wav"), body["text"]))
        except Exception as e:  # surfaced to the Voice Lab, not swallowed
            return self._send(500, {"error": f"{type(e).__name__}: {e}"})
        self._send(404, {"error": "not found"})


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("say")
    s.add_argument("text")
    s.add_argument("--profile", default="unit-01")
    s.add_argument("--out", required=True)
    b = sub.add_parser("batch")
    b.add_argument("lines")
    b.add_argument("--profile", default="unit-01")
    b.add_argument("--outdir", required=True)
    c = sub.add_parser("check")
    c.add_argument("wav")
    c.add_argument("--text", required=True)
    v = sub.add_parser("serve")
    v.add_argument("--port", type=int, default=7811)
    a = ap.parse_args()

    if a.cmd == "say":
        print(json.dumps(render(a.text, load_profile(a.profile), Path(a.out)), indent=1))
    elif a.cmd == "batch":
        # lines.json: [{"id": "hook", "text": "..."}]; writes <outdir>/<id>.wav + voice.json (timings for the reel)
        profile = load_profile(a.profile)
        out = Path(a.outdir)
        result = []
        for item in json.loads(Path(a.lines).read_text()):
            r = render(item["text"], profile, out / f"{item['id']}.wav")
            result.append({"id": item["id"], "text": item["text"], "file": f"{item['id']}.wav", "duration": r["duration"], "words": r["words"]})
            print(f"  {item['id']}: {r['duration']:.2f}s, {len(r['words'])} words", file=sys.stderr)
        (out / "voice.json").write_text(json.dumps({"profile": profile.get("name"), "lines": result}, indent=1))
    elif a.cmd == "check":
        print(json.dumps(check(a.wav, a.text), indent=1))
    elif a.cmd == "serve":
        PROFILES.mkdir(exist_ok=True)
        print(f"voice lab api on http://127.0.0.1:{a.port}", flush=True)
        ThreadingHTTPServer(("127.0.0.1", a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
