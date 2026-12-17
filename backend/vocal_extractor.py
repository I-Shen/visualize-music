import hashlib
import json
import os
import subprocess
import tempfile
import urllib.request
from pathlib import Path
from typing import Any, Dict, Optional

import numpy as np
from scipy.ndimage import median_filter
from scipy.signal import stft

CACHE_DIR = Path(tempfile.gettempdir()) / "vm_vocal_cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

MODEL_DIR = Path(tempfile.gettempdir()) / "vm_models"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

TARGET_SR = 16000
TARGET_FPS = 20
HOP_SAMPLES = TARGET_SR // TARGET_FPS  # 800 samples -> 20 Hz
N_FFT = 1024

# Optional lightweight ONNX vocal separation model (auto-downloaded if onnxruntime is installed)
DEFAULT_ONNX_URL = os.environ.get(
    "VOCAL_ONNX_URL",
    "https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR_MDXNET_KARA_2.onnx",
)
ENABLE_NEURAL_VOCAL = os.environ.get("ENABLE_NEURAL_VOCAL", "1") == "1"

_ONNX_SESSION = None
_ONNX_TRIED = False


def _cache_path(video_key: str) -> Path:
    digest = hashlib.sha256(f"v3_neural_midside_{video_key}".encode("utf-8")).hexdigest()[:24]
    return CACHE_DIR / f"{digest}.json"


def _get_onnx_session():
    """Lazy-load optional ONNX vocal separation session if onnxruntime is available."""
    global _ONNX_SESSION, _ONNX_TRIED
    if _ONNX_TRIED:
        return _ONNX_SESSION
    _ONNX_TRIED = True

    if not ENABLE_NEURAL_VOCAL:
        return None

    try:
        import onnxruntime as ort  # type: ignore
    except ImportError:
        return None

    model_path = MODEL_DIR / "vocal_mdx.onnx"
    if not model_path.exists():
        try:
            req = urllib.request.Request(
                DEFAULT_ONNX_URL, headers={"User-Agent": "visualize-music-backend/1.0"}
            )
            with urllib.request.urlopen(req, timeout=25) as resp:
                model_path.write_bytes(resp.read())
        except Exception:
            return None

    try:
        sess_opts = ort.SessionOptions()
        sess_opts.intra_op_num_threads = 2
        sess_opts.inter_op_num_threads = 1
        _ONNX_SESSION = ort.InferenceSession(
            str(model_path), sess_options=sess_opts, providers=["CPUExecutionProvider"]
        )
        return _ONNX_SESSION
    except Exception:
        return None


def _decode_stream_to_stereo_16k(stream_url: str, max_seconds: int = 600) -> np.ndarray:
    """Decode audio stream directly to 16 kHz Stereo float32 PCM (shape: [samples, 2])."""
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
        "2",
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

    raw = np.frombuffer(proc.stdout, dtype=np.float32)
    frames = raw.size // 2
    if frames < N_FFT:
        return np.zeros((0, 2), dtype=np.float32)
    return raw[: frames * 2].reshape(frames, 2)


def _compute_neural_onnx_vocal_curve(stereo_audio: np.ndarray) -> Optional[Dict[str, Any]]:
    """
    Run chunked MDX-Net ONNX neural inference if model input shape matches [1, 4, F, T].
    Returns None cleanly if model shape is incompatible or memory-constrained, falling back to Mid-Side STFT.
    """
    sess = _get_onnx_session()
    if sess is None:
        return None

    try:
        inp = sess.get_inputs()[0]
        shape = inp.shape  # Typically [batch, 4, dim_f, dim_t]
        if len(shape) != 4 or shape[1] != 4:
            return None

        dim_f = int(shape[2]) if isinstance(shape[2], int) else 2048
        dim_t = int(shape[3]) if isinstance(shape[3], int) else 256
        n_fft = (dim_f - 1) * 2 if dim_f <= 2048 else 6144
        hop = 1024

        left = stereo_audio[:, 0]
        right = stereo_audio[:, 1]
        duration = float(left.size) / float(TARGET_SR)

        _, _, zl = stft(left, fs=TARGET_SR, nperseg=n_fft, noverlap=n_fft - hop)
        _, _, zr = stft(right, fs=TARGET_SR, nperseg=n_fft, noverlap=n_fft - hop)

        if zl.shape[0] < dim_f:
            return None

        zl = zl[:dim_f, :]
        zr = zr[:dim_f, :]
        total_t = zl.shape[1]

        vocal_mag_frames = np.zeros(total_t, dtype=np.float32)
        for start in range(0, total_t, dim_t):
            end = min(total_t, start + dim_t)
            chunk_len = end - start
            spec = np.zeros((1, 4, dim_f, dim_t), dtype=np.float32)
            spec[0, 0, :, :chunk_len] = np.real(zl[:, start:end])
            spec[0, 1, :, :chunk_len] = np.imag(zl[:, start:end])
            spec[0, 2, :, :chunk_len] = np.real(zr[:, start:end])
            spec[0, 3, :, :chunk_len] = np.imag(zr[:, start:end])

            out = sess.run(None, {inp.name: spec})[0]
            # UVR_MDXNET_KARA_2 outputs instrumental; subtract from mix to get pure vocals
            inst_l = out[0, 0, :, :chunk_len] + 1j * out[0, 1, :, :chunk_len]
            inst_r = out[0, 2, :, :chunk_len] + 1j * out[0, 3, :, :chunk_len]
            voc_l = zl[:, start:end] - inst_l
            voc_r = zr[:, start:end] - inst_r
            mag = 0.5 * (np.abs(voc_l) + np.abs(voc_r))
            vocal_mag_frames[start:end] = np.mean(mag, axis=0)

        # Resample to TARGET_FPS (20 Hz)
        target_len = max(1, int(round(duration * TARGET_FPS)))
        x_old = np.linspace(0.0, 1.0, vocal_mag_frames.size)
        x_new = np.linspace(0.0, 1.0, target_len)
        resampled = np.interp(x_new, x_old, vocal_mag_frames).astype(np.float32)

        p97 = float(np.percentile(resampled, 97)) if resampled.size > 0 else 1.0
        norm = np.clip(resampled / max(1e-6, p97), 0.0, 1.0)
        norm = np.where(norm < 0.16, 0.0, (norm - 0.16) / 0.84)

        return {
            "fps": TARGET_FPS,
            "duration": round(duration, 2),
            "curve": [round(float(v), 3) for v in norm],
            "engine": "onnx-mdx",
        }
    except Exception:
        return None


def compute_midside_vocal_curve(stereo_audio: np.ndarray) -> Dict[str, Any]:
    """
    High-precision Stereo Mid-Side Center Extraction + Harmonic-Percussive STFT (16 kHz, 20 fps).
    Lead vocals are center-panned (Mid), while guitars/synths/reverb spread to Side.
    Subtracting Side energy spectrally eliminates most non-vocal instruments cleanly.
    """
    if stereo_audio.shape[0] < N_FFT:
        return {"fps": TARGET_FPS, "duration": 0.0, "curve": [0.0], "engine": "midside-stft"}

    left = stereo_audio[:, 0]
    right = stereo_audio[:, 1]
    duration = float(left.size) / float(TARGET_SR)

    mid = 0.5 * (left + right)
    side = 0.5 * (left - right)
    noverlap = N_FFT - HOP_SAMPLES

    freqs, _, z_mid = stft(
        mid, fs=TARGET_SR, nperseg=N_FFT, noverlap=noverlap, boundary="zeros", padded=True
    )
    _, _, z_side = stft(
        side, fs=TARGET_SR, nperseg=N_FFT, noverlap=noverlap, boundary="zeros", padded=True
    )

    mag_mid = np.abs(z_mid).astype(np.float32)
    mag_side = np.abs(z_side).astype(np.float32)

    # Spectral Center-Channel Extraction: suppress panned instruments & stereo reverb
    center_mag = np.maximum(0.0, mag_mid - 0.85 * mag_side)

    # Harmonic-Percussive Wiener Masking on center signal
    harm = median_filter(center_mag, size=(1, 17))
    perc = median_filter(center_mag, size=(17, 1))
    eps = 1e-8
    h_mask = (harm ** 2) / (harm ** 2 + perc ** 2 + eps)
    harm_mag = center_mag * h_mask

    # Human vocal formant weighting (280 Hz - 3600 Hz)
    vocal_mask = (freqs >= 280.0) & (freqs <= 3600.0)
    presence_mask = (freqs >= 900.0) & (freqs <= 3200.0)
    low_mask = freqs < 220.0

    vocal_energy = np.mean(harm_mag[vocal_mask, :], axis=0)
    presence_energy = np.mean(harm_mag[presence_mask, :], axis=0)
    low_energy = np.mean(mag_mid[low_mask, :], axis=0)

    combined = 0.52 * vocal_energy + 0.68 * presence_energy - 0.28 * low_energy
    combined = np.maximum(0.0, combined)

    p97 = float(np.percentile(combined, 97)) if combined.size > 0 else 1.0
    norm = np.clip(combined / max(1e-6, p97), 0.0, 1.0)

    # Strict vocal gate so pure instrumental parts settle cleanly to 0.0
    norm = np.where(norm < 0.22, 0.0, (norm - 0.22) / 0.78)

    if norm.size >= 3:
        kernel = np.array([0.25, 0.5, 0.25], dtype=np.float32)
        norm = np.convolve(norm, kernel, mode="same")
        norm = np.where(norm < 0.05, 0.0, norm)

    return {
        "fps": TARGET_FPS,
        "duration": round(duration, 2),
        "curve": [round(float(v), 3) for v in norm],
        "engine": "midside-stft",
    }


def extract_vocal_curve_cached(video_key: str, stream_url: str) -> Dict[str, Any]:
    cache_file = _cache_path(video_key)
    if cache_file.exists():
        try:
            with cache_file.open("r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass

    stereo_audio = _decode_stream_to_stereo_16k(stream_url)
    result = _compute_neural_onnx_vocal_curve(stereo_audio)
    if result is None:
        result = compute_midside_vocal_curve(stereo_audio)

    try:
        with cache_file.open("w", encoding="utf-8") as f:
            json.dump(result, f)
    except Exception:
        pass

    return result
