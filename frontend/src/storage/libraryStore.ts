import { DEFAULT_BACKEND_URL, DEFAULT_DSP_CONFIG, DEFAULT_TRACKS, PALETTES } from '../constants';
import type { DspConfig, Palette, StyleId, TrackItem } from '../types';

const STORAGE_TRACKS_KEY = 'vm_tracks_v1';
const STORAGE_PREFS_KEY = 'vm_prefs_v1';
const STORAGE_BACKEND_KEY = 'vm_backend_url_v1';

export interface UserPrefs {
  styleId: StyleId;
  palette: Palette;
  paletteIdx: number;
  sensitivity: number;
  speed: number;
  bassGain: number;
  vocalEqGain: number;
  repeat: boolean;
  lyricsOn: boolean;
  dsp: DspConfig;
}

export function loadStoredTracks(): TrackItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_TRACKS_KEY);
    if (!raw) return DEFAULT_TRACKS;
    const parsed = JSON.parse(raw) as TrackItem[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // ignore corrupted storage
  }
  return DEFAULT_TRACKS;
}

export function saveStoredTracks(tracks: TrackItem[]): void {
  try {
    localStorage.setItem(STORAGE_TRACKS_KEY, JSON.stringify(tracks.slice(0, 60)));
  } catch {
    // ignore quota errors
  }
}

export function loadStoredPrefs(): Partial<UserPrefs> {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<UserPrefs>;
  } catch {
    return {};
  }
}

export function saveStoredPrefs(prefs: UserPrefs): void {
  try {
    localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadBackendUrl(): string {
  try {
    const raw = localStorage.getItem(STORAGE_BACKEND_KEY);
    if (raw && raw.trim().startsWith('http')) {
      return raw.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }
  return DEFAULT_BACKEND_URL.replace(/\/+$/, '');
}

export function saveBackendUrl(url: string): string {
  const cleaned = url.trim().replace(/\/+$/, '') || DEFAULT_BACKEND_URL.replace(/\/+$/, '');
  try {
    localStorage.setItem(STORAGE_BACKEND_KEY, cleaned);
  } catch {
    // ignore
  }
  return cleaned;
}

export function getDefaultPalette(): Palette {
  return { ...PALETTES[0] };
}

export function getDefaultDspConfig(): DspConfig {
  return { ...DEFAULT_DSP_CONFIG };
}
