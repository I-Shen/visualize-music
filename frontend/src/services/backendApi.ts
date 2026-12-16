import type { VocalCurveData } from '../types';

export interface YouTubeMetadata {
  id: string;
  title: string;
  artist: string;
  duration: number;
  thumbnail: string;
  url: string;
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Allow direct 11-char video ID if pasted alone
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  try {
    const withProto = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const u = new URL(withProto);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const seg = u.pathname.split('/').filter(Boolean)[0];
      return seg && seg.length >= 6 ? seg : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com'
    ) {
      const vParam = u.searchParams.get('v');
      if (vParam && vParam.length >= 6) return vParam;

      const parts = u.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live')
      ) {
        return parts[1];
      }
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

export function isYouTubeUrl(url: string): boolean {
  return extractYouTubeVideoId(url) !== null;
}

export function isDirectAudioUrl(url: string): boolean {
  return /^https?:\/\/.+\.(mp3|wav|ogg|m4a|aac|flac|webm)(\?.*)?$/i.test(
    url.trim()
  );
}

export function isDemoTrackUrl(url: string): boolean {
  return (
    url.includes('cyber_vocal_01') ||
    url.includes('midnight_rain_02') ||
    url.includes('tokyo_drive_03') ||
    url.includes('afterhours_mix_04')
  );
}

export function buildStreamUrl(backendUrl: string, ytUrl: string): string {
  const base = backendUrl.replace(/\/+$/, '');
  return `${base}/api/stream?url=${encodeURIComponent(ytUrl)}`;
}

// Fast cached health check so we never stall waiting on an offline backend
const healthCache = new Map<string, { ok: boolean; ts: number }>();

export async function checkBackendHealth(backendUrl: string): Promise<boolean> {
  const base = backendUrl.replace(/\/+$/, '');
  if (!base.startsWith('http')) return false;

  const cached = healthCache.get(base);
  if (cached && Date.now() - cached.ts < 60_000) {
    return cached.ok;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2200);
  try {
    const res = await fetch(`${base}/health`, { signal: controller.signal });
    const ok = res.ok;
    healthCache.set(base, { ok, ts: Date.now() });
    return ok;
  } catch {
    healthCache.set(base, { ok: false, ts: Date.now() });
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchYouTubeOEmbedMetadata(
  ytUrl: string
): Promise<YouTubeMetadata | null> {
  const videoId = extractYouTubeVideoId(ytUrl);
  if (!videoId) return null;

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(
      `https://noembed.com/embed?url=${encodeURIComponent(canonicalUrl)}`,
      { signal: controller.signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
      error?: string;
    };
    if (!data || data.error || !data.title) return null;

    return {
      id: videoId,
      title: data.title,
      artist: (data.author_name || 'YouTube').replace(/ - Topic$/i, ''),
      duration: 0,
      thumbnail:
        data.thumbnail_url ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      url: ytUrl,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function fetchYouTubeMetadata(
  backendUrl: string,
  ytUrl: string
): Promise<YouTubeMetadata | null> {
  const base = backendUrl.replace(/\/+$/, '');
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(
      `${base}/api/metadata?url=${encodeURIComponent(ytUrl)}`,
      { signal: controller.signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as YouTubeMetadata;
    if (!data || !data.title) return null;
    return data;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function fetchVocalCurve(
  backendUrl: string,
  ytUrl: string,
  signal?: AbortSignal
): Promise<VocalCurveData | null> {
  const base = backendUrl.replace(/\/+$/, '');
  try {
    const res = await fetch(
      `${base}/api/vocal-curve?url=${encodeURIComponent(ytUrl)}`,
      { signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as VocalCurveData;
    if (!data || !Array.isArray(data.curve) || data.curve.length === 0)
      return null;
    return data;
  } catch {
    return null;
  }
}
