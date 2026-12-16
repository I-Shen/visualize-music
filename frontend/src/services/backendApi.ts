import type { VocalCurveData } from '../types';

export interface YouTubeMetadata {
  id: string;
  title: string;
  artist: string;
  duration: number;
  thumbnail: string;
  url: string;
}

export function isYouTubeUrl(url: string): boolean {
  return /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(url.trim());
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

export async function fetchYouTubeMetadata(
  backendUrl: string,
  ytUrl: string
): Promise<YouTubeMetadata | null> {
  const base = backendUrl.replace(/\/+$/, '');
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch(`${base}/api/metadata?url=${encodeURIComponent(ytUrl)}`, {
      signal: controller.signal,
    });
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
    const res = await fetch(`${base}/api/vocal-curve?url=${encodeURIComponent(ytUrl)}`, {
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as VocalCurveData;
    if (!data || !Array.isArray(data.curve) || data.curve.length === 0) return null;
    return data;
  } catch {
    return null;
  }
}
