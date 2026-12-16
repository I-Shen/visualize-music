import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Dict, Any

import numpy as np
from scipy.ndimage import median_filter
from scipy.signal import stft

CACHE_DIR = Path(tempfile.gettempdir()) / "vm_vocal_cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

TARGET_SR = 16000
TARGET_FPS = 20
HOP_SAMPLES = TARGET_SR // TARGET_FPS  # 800 samples -> 20 Hz
N_FFT = 1024


def _cache_path(video_key: str) -> Path:
    digest = hashlib.sha256(f"v2_{video_key}".encode("utf-8")).hexdigest()[:24]
    return CACHE_DIR / f"{digest}.json"


def _decode_stream_to_mono_16k(stream_url: str, max_seconds: int = 600) -> np.ndarray:
    """Decode audio stream directly to 16 kHz Mono float32 PCM via FFmpeg pipe."""
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-t",
        str(max_seconds),
        "-i",
        stream_url,
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(TARGET_SR),
        "-f",
        "f32le",
        "pipe:1",
    ]
    proc = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=90,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout:
        err = proc.stderr.decode("utf-8", errors="ignore")[:300]
        raise RuntimeError(f"FFmpeg decode failed: {err}")

    audio = np.frombuffer(proc.stdout, dtype=np.float32)
    return audio


def compute_vocal_energy_curve(audio: np.ndarray) -> Dict[str, Any]:
    """
    Extract harmonic vocal-band energy curve (16 kHz Mono, 20 fps).
    Uses STFT + Harmonic/Percussive Wiener masking + vocal formant weighting
    so drums/bass stay suppressed while singing voice drives the visualizer.
    """
    if audio.size < N_FFT:
        return {"fps": TARGET_FPS, "duration": 0.0, "curve": [0.0]}

    duration = float(audio.size) / float(TARGET_SR)
    noverlap = N_FFT - HOP_SAMPLES

    freqs, _, zxx = stft(
        audio,
        fs=TARGET_SR,
        nperseg=N_FFT,
        noverlap=noverlap,
        boundary="zeros",
        padded=True,
    )
    mag = np.abs(zxx).astype(np.float32)

    # Harmonic-Percussive separation via median filtering
    harm = median_filter(mag, size=(1, 17))
    perc = median_filter(mag, size=(17, 1))
    eps = 1e-8
    h_mask = (harm ** 2) / (harm ** 2 + perc ** 2 + eps)
    harm_mag = mag * h_mask

    # Vocal formant weighting: emphasize 280 Hz - 3600 Hz (human voice fundamentals & formants)
    vocal_mask = (freqs >= 280.0) & (freqs <= 3600.0)
    presence_mask = (freqs >= 900.0) & (freqs <= 3200.0)
    low_mask = freqs < 220.0

    vocal_energy = np.mean(harm_mag[vocal_mask, :], axis=0)
    presence_energy = np.mean(harm_mag[presence_mask, :], axis=0)
    low_energy = np.mean(mag[low_mask, :], axis=0)

    # Combine vocal formant energy while strongly penalizing bass & non-vocal instrumental sections
    combined = 0.55 * vocal_energy + 0.65 * presence_energy - 0.30 * low_energy
    combined = np.maximum(0.0, combined)

    # Normalize robustly using 97th percentile
    p97 = float(np.percentile(combined, 97)) if combined.size > 0 else 1.0
    if p97 > 1e-6:
        norm = np.clip(combined / p97, 0.0, 1.0)
    else:
        norm = np.zeros_like(combined)

    # Stricter vocal gate so pure instrumental/music-only parts drop cleanly to 0.0
    norm = np.where(norm < 0.24, 0.0, (norm - 0.24) / 0.76)

    # Smooth lightly with 3-frame moving average
    if norm.size >= 3:
        kernel = np.array([0.25, 0.5, 0.25], dtype=np.float32)
        norm = np.convolve(norm, kernel, mode="same")
        norm = np.where(norm < 0.06, 0.0, norm)

    curve = [round(float(v), 3) for v in norm]
    return {
        "fps": TARGET_FPS,
        "duration": round(duration, 2),
        "curve": curve,
    }


def extract_vocal_curve_cached(video_key: str, stream_url: str) -> Dict[str, Any]:
    cache_file = _cache_path(video_key)
    if cache_file.exists():
        try:
            with cache_file.open("r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass

    audio = _decode_stream_to_mono_16k(stream_url)
    result = compute_vocal_energy_curve(audio)

    try:
        with cache_file.open("w", encoding="utf-8") as f:
            json.dump(result, f)
    except Exception:
        pass

    return result
