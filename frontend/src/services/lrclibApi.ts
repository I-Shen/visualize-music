import type { LyricLine } from '../types';

function cleanTrackQuery(raw: string): string {
  return raw
    .replace(/\((official|lyric|audio|music\s*video|hd|4k|mv|visualizer|feat\.?[^)]*)\)/gi, '')
    .replace(/\[(official|lyric|audio|music\s*video|hd|4k|mv|visualizer)[^\]]*\]/gi, '')
    .replace(/official\s*(music\s*)?video/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseLrc(lrcText: string, trackDuration: number): LyricLine[] {
  const lines = lrcText.split(/\r?\n/);
  const parsed: { time: number; text: string }[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const line of lines) {
    const matches = [...line.matchAll(timeRegex)];
    if (matches.length === 0) continue;
    const text = line.replace(timeRegex, '').trim();
    for (const m of matches) {
      const min = parseInt(m[1], 10);
      const sec = parseInt(m[2], 10);
      const msRaw = m[3] || '0';
      const ms = parseInt(msRaw.padEnd(3, '0').slice(0, 3), 10) / 1000;
      parsed.push({ time: min * 60 + sec + ms, text });
    }
  }

  parsed.sort((a, b) => a.time - b.time);
  if (parsed.length === 0) return [];

  const result: LyricLine[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const curr = parsed[i];
    const nextTime =
      i < parsed.length - 1 ? parsed[i + 1].time : Math.max(curr.time + 6, trackDuration);
    const hasText = curr.text.length > 0;
    result.push({
      start: curr.time,
      end: Math.max(curr.time + 0.5, nextTime),
      text: hasText ? curr.text : '♪  ♪  ♪',
      vocal: hasText,
    });
  }
  return result;
}

interface LrcLibItem {
  syncedLyrics?: string | null;
  instrumental?: boolean;
}

export async function fetchSyncedLyrics(
  title: string,
  artist: string,
  duration: number
): Promise<LyricLine[] | null> {
  const cleanTitle = cleanTrackQuery(title);
  const cleanArtist = cleanTrackQuery(artist).replace(/ - Topic$/i, '');

  if (!cleanTitle) return null;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6500);

  try {
    const q = encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim());
    const res = await fetch(`https://lrclib.net/api/search?q=${q}`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const items = (await res.json()) as LrcLibItem[];
    if (!Array.isArray(items) || items.length === 0) return null;

    const match = items.find(
      (it) => !it.instrumental && typeof it.syncedLyrics === 'string' && it.syncedLyrics.trim().length > 10
    );
    if (!match || !match.syncedLyrics) return null;

    const parsed = parseLrc(match.syncedLyrics, duration || 240);
    return parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}
