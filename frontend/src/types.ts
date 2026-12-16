export type StyleId =
  | 'bars2d'
  | 'ring2d'
  | 'wave2d'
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
}

export type ReactMode = 'beat' | 'vocal';
export type LibFilter = 'all' | 'fav';
export type SheetTab = 'styles' | 'audio' | 'library';
