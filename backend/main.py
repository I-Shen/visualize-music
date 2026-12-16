import asyncio
import os
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlparse

import httpx
import yt_dlp
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from vocal_extractor import extract_vocal_curve_cached

app = FastAPI(title="Visualize Music Backend", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "HEAD", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=[
        "Content-Range",
        "Accept-Ranges",
        "Content-Length",
        "Content-Type",
    ],
)


@app.middleware("http")
async def add_pna_header(request: Request, call_next):
    response = await call_next(request)
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


COOKIES_FILE = Path(tempfile.gettempdir()) / "yt_cookies.txt"
STREAM_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
CACHE_TTL_SECONDS = 20 * 60


def _ensure_cookies_file() -> Optional[str]:
    raw_cookies = os.environ.get("YOUTUBE_COOKIES", "").strip()
    if not raw_cookies:
        return None
    try:
        COOKIES_FILE.write_text(raw_cookies, encoding="utf-8")
        return str(COOKIES_FILE)
    except Exception:
        return None


def _validate_url(url: str) -> str:
    cleaned = url.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise HTTPException(status_code=400, detail="URL tidak valid.")
    return cleaned


def _extract_yt_info_sync(url: str) -> Dict[str, Any]:
    now = time.time()
    cached = STREAM_CACHE.get(url)
    if cached and (now - cached[0]) < CACHE_TTL_SECONDS:
        return cached[1]

    ydl_opts: Dict[str, Any] = {
        "format": "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best",
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "skip_download": True,
        "geo_bypass": True,
        "extractor_args": {
            "youtube": {
                "player_client": ["android", "web"],
            }
        },
    }

    cookie_path = _ensure_cookies_file()
    if cookie_path:
        ydl_opts["cookiefile"] = cookie_path

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=False)
        if not info:
            raise RuntimeError("Gagal mengambil info audio.")

    stream_url = info.get("url")
    if not stream_url and info.get("formats"):
        audio_fmts = [
            f
            for f in info["formats"]
            if f.get("acodec") != "none" and f.get("url")
        ]
        if audio_fmts:
            audio_fmts.sort(key=lambda f: f.get("abr") or 0, reverse=True)
            stream_url = audio_fmts[0]["url"]

    if not stream_url:
        raise RuntimeError("URL stream audio tidak ditemukan.")

    title = info.get("track") or info.get("title") or "YouTube Audio"
    artist = (
        info.get("artist")
        or info.get("uploader")
        or info.get("channel")
        or "Unknown Artist"
    )
    duration = int(info.get("duration") or 0)
    thumbnail = info.get("thumbnail") or ""
    video_id = info.get("id") or url
    http_headers = info.get("http_headers") or {}
    ext = info.get("ext") or "m4a"

    mime_map = {
        "m4a": "audio/mp4",
        "mp4": "audio/mp4",
        "webm": "audio/webm",
        "opus": "audio/ogg",
        "mp3": "audio/mpeg",
    }
    content_type = mime_map.get(ext, "audio/mpeg")

    payload = {
        "id": video_id,
        "title": title,
        "artist": artist,
        "duration": duration,
        "thumbnail": thumbnail,
        "url": url,
        "stream_url": stream_url,
        "http_headers": http_headers,
        "content_type": content_type,
    }

    # Prune cache if oversized
    if len(STREAM_CACHE) > 40:
        oldest_key = min(STREAM_CACHE.items(), key=lambda kv: kv[1][0])[0]
        STREAM_CACHE.pop(oldest_key, None)

    STREAM_CACHE[url] = (now, payload)
    return payload


async def _get_yt_info(url: str) -> Dict[str, Any]:
    try:
        return await asyncio.to_thread(_extract_yt_info_sync, url)
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Gagal memuat sumber audio: {str(exc)[:200]}",
        ) from exc


@app.get("/")
@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "visualize-music-backend",
        "cookies_configured": bool(os.environ.get("YOUTUBE_COOKIES", "").strip()),
    }


@app.get("/api/metadata")
async def get_metadata(url: str = Query(..., description="URL YouTube / YouTube Music")):
    clean_url = _validate_url(url)
    info = await _get_yt_info(clean_url)
    return JSONResponse(
        {
            "id": info["id"],
            "title": info["title"],
            "artist": info["artist"],
            "duration": info["duration"],
            "thumbnail": info["thumbnail"],
            "url": info["url"],
        }
    )


@app.get("/api/stream")
async def stream_audio(
    request: Request,
    url: str = Query(..., description="URL YouTube / YouTube Music"),
):
    """
    HTTP 206 Partial Content Byte-Range audio proxy so mobile scrubbing never resets to 00:00.
    """
    clean_url = _validate_url(url)
    info = await _get_yt_info(clean_url)

    upstream_headers: Dict[str, str] = {}
    for k, v in info.get("http_headers", {}).items():
        if k.lower() in ("user-agent", "referer", "accept-language"):
            upstream_headers[k] = str(v)

    range_header = request.headers.get("range")
    if range_header:
        upstream_headers["Range"] = range_header

    client = httpx.AsyncClient(follow_redirects=True, timeout=30.0)
    req = client.build_request("GET", info["stream_url"], headers=upstream_headers)
    upstream = await client.send(req, stream=True)

    if upstream.status_code >= 400:
        await upstream.aclose()
        await client.aclose()
        # Invalidate cached stream URL and retry once
        STREAM_CACHE.pop(clean_url, None)
        raise HTTPException(
            status_code=502,
            detail=f"Upstream audio menolak permintaan (HTTP {upstream.status_code}).",
        )

    resp_headers: Dict[str, str] = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
    }
    if "content-range" in upstream.headers:
        resp_headers["Content-Range"] = upstream.headers["content-range"]
    if "content-length" in upstream.headers:
        resp_headers["Content-Length"] = upstream.headers["content-length"]

    media_type = upstream.headers.get("content-type") or info["content_type"]
    status_code = upstream.status_code

    async def body_iter():
        try:
            async for chunk in upstream.aiter_bytes(chunk_size=65536):
                yield chunk
        finally:
            await upstream.aclose()
            await client.aclose()

    return StreamingResponse(
        body_iter(),
        status_code=status_code,
        media_type=media_type,
        headers=resp_headers,
    )


@app.get("/api/vocal-curve")
async def get_vocal_curve(url: str = Query(..., description="URL YouTube / YouTube Music")):
    """
    Extract 16 kHz Mono vocal energy curve JSON (~20 fps) with server-side caching.
    """
    clean_url = _validate_url(url)
    info = await _get_yt_info(clean_url)
    try:
        result = await asyncio.to_thread(
            extract_vocal_curve_cached, info["id"], info["stream_url"]
        )
        return JSONResponse(result)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Gagal mengekstrak kurva vokal: {str(exc)[:200]}",
        ) from exc
