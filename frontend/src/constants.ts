import type { DspConfig, DspProfileId, Palette, StyleMeta, TrackItem } from './types';

export const DEFAULT_BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  'https://arek217g-visualize-music-backend.hf.space';

export const STYLES_CATALOG: StyleMeta[] = [
  { id: 'bars2d', name: 'Neon Spectrum', tag: '2D' },
  { id: 'ring2d', name: 'Radial Halo', tag: '2D' },
  { id: 'wave2d', name: 'Aurora Waves', tag: '2D' },
  { id: 'pulse2d', name: 'Pulse EKG', tag: '2D' },
  { id: 'sphere3d', name: 'Plasma Orb', tag: '3D' },
  { id: 'terrain3d', name: 'Synth Horizon', tag: '3D' },
  { id: 'galaxy3d', name: 'Supernova', tag: '3D' },
  { id: 'tunnel3d', name: 'Warp Tunnel', tag: '3D' },
];

export const PALETTES: Palette[] = [
  { name: 'Cyber', primary: '#22d3ee', secondary: '#a855f7', bg: '#060813' },
  { name: 'Sunset', primary: '#fb923c', secondary: '#f43f5e', bg: '#12070d' },
  { name: 'Aurora', primary: '#34d399', secondary: '#38bdf8', bg: '#041012' },
  { name: 'Sakura', primary: '#f472b6', secondary: '#818cf8', bg: '#0b0614' },
  { name: 'Gold', primary: '#facc15', secondary: '#fb7185', bg: '#100b05' },
];

export const DSP_PRESETS: Record<Exclude<DspProfileId, 'custom'>, DspConfig> = {
  balanced: {
    profile: 'balanced',
    scale: 'log',
    attackMs: 12,
    releaseMs: 210,
    bassTilt: 0.35,
    fluxWeight: 1.0,
    peakDecay: 0.94,
    spectrumCompress: 0.72,
  },
  punchy: {
    profile: 'punchy',
    scale: 'mel',
    attackMs: 6,
    releaseMs: 130,
    bassTilt: 0.25,
    fluxWeight: 1.55,
    peakDecay: 0.91,
    spectrumCompress: 0.82,
  },
  smooth: {
    profile: 'smooth',
    scale: 'log',
    attackMs: 26,
    releaseMs: 340,
    bassTilt: 0.42,
    fluxWeight: 0.55,
    peakDecay: 0.965,
    spectrumCompress: 0.65,
  },
};

export const DEFAULT_DSP_CONFIG: DspConfig = { ...DSP_PRESETS.balanced };

export const DEFAULT_TRACKS: TrackItem[] = [
  {
    id: 't1',
    title: 'Cybernetic Dreams',
    artist: 'Neon Collective',
    url: 'https://music.youtube.com/watch?v=cyber_vocal_01',
    bpm: 124,
    baseNote: 220,
    duration: 180,
    fav: true,
    autoPaletteIdx: 0,
    hasLyrics: true,
    isDemo: true,
    lyrics: [
      { start: 0, end: 8, text: 'Menembus cahaya malam kota neon', vocal: true },
      { start: 8, end: 16, text: 'Suara langkah berpadu dalam irama', vocal: true },
      { start: 16, end: 24, text: '♪  ♪  ♪', vocal: false },
      { start: 24, end: 32, text: 'Terbang melintasi batas frekuensi', vocal: true },
      { start: 32, end: 40, text: 'Gelombang suara menyala di angkasa', vocal: true },
      { start: 40, end: 48, text: '♪  ♪  ♪', vocal: false },
    ],
  },
  {
    id: 't2',
    title: 'Midnight Rain Session',
    artist: 'Luna Acoustic',
    url: 'https://www.youtube.com/watch?v=midnight_rain_02',
    bpm: 92,
    baseNote: 196,
    duration: 210,
    fav: false,
    autoPaletteIdx: 2,
    hasLyrics: true,
    isDemo: true,
    lyrics: [
      { start: 0, end: 8, text: 'Rintik hujan jatuh perlahan di jendela', vocal: true },
      { start: 8, end: 16, text: '♪  ♪  ♪', vocal: false },
      { start: 16, end: 24, text: 'Menyimpan cerita di balik sunyi malam', vocal: true },
      { start: 24, end: 32, text: 'Nada lembut mengalun tanpa batas', vocal: true },
      { start: 32, end: 40, text: '♪  ♪  ♪', vocal: false },
      { start: 40, end: 48, text: 'Kembali bernyanyi menyambut pagi', vocal: true },
    ],
  },
  {
    id: 't3',
    title: 'Tokyo Overdrive',
    artist: 'Shibuya Synth',
    url: 'https://music.youtube.com/watch?v=tokyo_drive_03',
    bpm: 138,
    baseNote: 246.94,
    duration: 165,
    fav: true,
    autoPaletteIdx: 1,
    hasLyrics: true,
    isDemo: true,
    lyrics: [
      { start: 0, end: 8, text: '♪  ♪  ♪', vocal: false },
      { start: 8, end: 16, text: 'Pacu kecepatan di jalur cahaya', vocal: true },
      { start: 16, end: 24, text: 'Detak jantung seirama dentuman bass', vocal: true },
      { start: 24, end: 32, text: '♪  ♪  ♪', vocal: false },
      { start: 32, end: 40, text: 'Jangan berhenti sampai garis akhir', vocal: true },
      { start: 40, end: 48, text: 'Suara kita menggema di ufuk timur', vocal: true },
    ],
  },
  {
    id: 't4',
    title: 'Afterhours Horizon (DJ Instrumental)',
    artist: 'Club Mix • Tanpa Lirik',
    url: 'https://www.youtube.com/watch?v=afterhours_mix_04',
    bpm: 128,
    baseNote: 207.65,
    duration: 240,
    fav: false,
    autoPaletteIdx: 3,
    hasLyrics: false,
    isDemo: true,
    lyrics: [{ start: 0, end: 48, text: '', vocal: false }],
  },
];

export const SPEED_OPTIONS = [
  { label: 'Slowed', value: 0.75 },
  { label: 'Normal', value: 1.0 },
  { label: '1.2x', value: 1.2 },
  { label: 'Nightcore', value: 1.4 },
] as const;
