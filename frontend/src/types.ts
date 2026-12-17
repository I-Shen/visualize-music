export type StyleId =
  | 'bars2d'
  | 'ring2d'
  | 'wave2d'
  | 'pulse2d'
  | 'sphere3d'
  | 'terrain3d'
  | 'galaxy3d'
  | 'tunnel3d';

export interface StyleMeta {
  id: StyleId;
  name: string;
  tag: '2D' | '3D';
}

export interface Palette {
  name: string;
  primary: string;
  secondary: string;
  bg: string;
}

export interface LyricLine {
  start: number;
  end: number;
  text: string;
  vocal: boolean;
}

export interface TrackItem {
  id: string;
  title: string;
  artist: string;
  url: string;
  bpm: number;
  baseNote: number;
  duration: number;
  fav: boolean;
  autoPaletteIdx: number;
  hasLyrics: boolean;
  lyrics: LyricLine[];
  isDemo?: boolean;
  thumbnail?: string;
}

export interface VocalCurveData {
  fps: number;
  duration: number;
  curve: number[];
  engine?: string;
}

export type DspProfileId = 'balanced' | 'punchy' | 'smooth' | 'custom';
export type FreqScaleMode = 'log' | 'mel' | 'linear';

export interface DspConfig {
  profile: DspProfileId;
  scale: FreqScaleMode;
  attackMs: number;      // 5..80 ms
  releaseMs: number;     // 60..450 ms
  bassTilt: number;      // 0..0.75 (bass attenuation tilt)
  fluxWeight: number;    // 0..2.0 (spectral flux onset punch)
  peakDecay: number;     // 0.85..0.985
  spectrumCompress: number; // 0..1.0 (adaptive spectrum cap)
}

export type ReactMode = 'beat' | 'vocal';
export type LibFilter = 'all' | 'fav';
export type SheetTab = 'styles' | 'audio' | 'library';
