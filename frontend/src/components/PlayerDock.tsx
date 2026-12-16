import React from 'react';
import type { Palette, ReactMode, StyleMeta, TrackItem } from '../types';

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return (m < 10 ? '0' + m : '' + m) + ':' + (r < 10 ? '0' + r : '' + r);
}

interface PlayerDockProps {
  track: TrackItem;
  palette: Palette;
  activeStyle: StyleMeta;
  isPlaying: boolean;
  currentTime: number;
  repeat: boolean;
  lyricsOn: boolean;
  reactMode: ReactMode;
  vocalReady: boolean;
  inputFocused: boolean;
  scrubbing: boolean;
  onToggleFav: () => void;
  onSetReactMode: (mode: ReactMode) => void;
  onScrubVisibility: (visible: boolean) => void;
  onSeekInput: (val: number) => void;
  onToggleRepeat: () => void;
  onSkip: (delta: number) => void;
  onTogglePlay: () => void;
  onToggleLyrics: () => void;
  onStepStyle: (dir: number) => void;
  onOpenSheet: () => void;
  onCyclePalette: () => void;
}

export const PlayerDock: React.FC<PlayerDockProps> = ({
  track,
  palette,
  activeStyle,
  isPlaying,
  currentTime,
  repeat,
  lyricsOn,
  reactMode,
  vocalReady,
  inputFocused,
  scrubbing,
  onToggleFav,
  onSetReactMode,
  onScrubVisibility,
  onSeekInput,
  onToggleRepeat,
  onSkip,
  onTogglePlay,
  onToggleLyrics,
  onStepStyle,
  onOpenSheet,
  onCyclePalette,
}) => {
  const pct = track.duration > 0 ? (currentTime / track.duration) * 100 : 0;
  const clampedPct = Math.max(7, Math.min(93, pct));
  const isVocal = reactMode === 'vocal';

  return (
    <div
      id="playerDock"
      className="player-dock rounded-[28px] p-3.5 bg-slate-950/80 backdrop-blur-2xl border border-white/15 space-y-3 transition-all duration-200 w-full max-w-[720px] mx-auto"
      style={{
        boxShadow:
          '0 12px 36px -8px rgba(0,0,0,0.85), 0 0 26px -12px var(--viz-primary)',
        opacity: inputFocused ? 0 : 1,
        pointerEvents: inputFocused ? 'none' : 'auto',
      }}
    >
      <div className="dock-grid space-y-3">
        {/* Track Header + Shimmer-Aware Mode Switch */}
        <div className="space-y-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                id="btnFav"
                onClick={onToggleFav}
                className={
                  track.fav
                    ? 'w-10 h-10 rounded-xl flex items-center justify-center bg-amber-400/20 text-amber-300 border border-amber-300/35 transition flex-shrink-0 text-sm'
                    : 'w-10 h-10 rounded-xl flex items-center justify-center bg-white/5 text-white/45 border border-white/10 transition flex-shrink-0 text-sm'
                }
                title="Simpan ke Favorit"
              >
                {track.fav ? '★' : '☆'}
              </button>
              <div className="min-w-0 flex-1">
                <p id="trackTitle" className="text-xs font-bold text-white truncate">
                  {track.title}
                </p>
                <p id="trackArtist" className="text-xs text-white/50 truncate">
                  {track.artist}
                </p>
              </div>
            </div>

            {/* Clean Irama | Vokal Pill */}
            <div className="flex items-center p-1 rounded-2xl bg-white/10 border border-white/10 flex-shrink-0">
              <button
                type="button"
                id="pillBeat"
                onClick={() => onSetReactMode('beat')}
                className="h-8 px-3 rounded-xl text-xs font-bold transition whitespace-nowrap"
                style={
                  !isVocal
                    ? { background: palette.primary, color: '#050814' }
                    : { background: 'transparent', color: 'rgba(255,255,255,0.75)' }
                }
              >
                Irama
              </button>
              <button
                type="button"
                id="pillVocal"
                onClick={() => onSetReactMode('vocal')}
                className={`h-8 px-3 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                  !vocalReady ? 'vocal-loading' : ''
                }`}
                style={
                  isVocal
                    ? { background: palette.secondary, color: '#ffffff' }
                    : { background: 'transparent', color: 'rgba(255,255,255,0.75)' }
                }
              >
                Vokal
              </button>
            </div>
          </div>

          {/* Seekbar with Floating Time Tooltip Above Thumb */}
          <div className="relative pt-1 space-y-1">
            <div
              id="scrubTooltip"
              className={`${
                scrubbing ? '' : 'hidden'
              } pointer-events-none absolute -top-8 -translate-x-1/2 px-2.5 py-1 rounded-lg text-xs font-mono font-bold text-slate-950 shadow-lg whitespace-nowrap`}
              style={{
                left: `${clampedPct}%`,
                background: 'var(--viz-primary)',
              }}
            >
              {formatTime(currentTime)}
            </div>
            <input
              id="seekBar"
              type="range"
              min={0}
              max={Math.max(1, track.duration)}
              step={0.2}
              value={Math.min(track.duration, currentTime)}
              onPointerDown={() => onScrubVisibility(true)}
              onPointerUp={() => onScrubVisibility(false)}
              onPointerCancel={() => onScrubVisibility(false)}
              onTouchEnd={() => onScrubVisibility(false)}
              onChange={(e) => onSeekInput(parseFloat(e.target.value))}
              className="neon-range"
            />
            <div className="flex items-center justify-between text-xs font-mono text-white/45">
              <span id="timeCurrent">{formatTime(currentTime)}</span>
              <span id="timeTotal">{formatTime(track.duration)}</span>
            </div>
          </div>
        </div>

        {/* 5 SPACIOUS >=44px THUMB CONTROLS + INSTANT < > STYLE BAR */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            {/* 1. Repeat (44x44px) */}
            <button
              type="button"
              id="btnRepeat"
              onClick={onToggleRepeat}
              className={
                repeat
                  ? 'w-11 h-11 rounded-full flex items-center justify-center bg-white/15 text-white border border-white/25 transition'
                  : 'w-11 h-11 rounded-full flex items-center justify-center bg-white/5 text-white/35 border border-white/10 transition'
              }
              title="Ulangi Lagu"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M17 1l4 4-4 4" />
                <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                <path d="M7 23l-4-4 4-4" />
                <path d="M21 13v2a4 4 0 0 1-4 4H3" />
              </svg>
            </button>

            {/* 2. Rewind -5s */}
            <button
              type="button"
              onClick={() => onSkip(-5)}
              className="h-11 px-3.5 rounded-full flex items-center gap-1 bg-white/10 hover:bg-white/20 active:scale-95 text-xs font-semibold text-white/90 border border-white/10 transition"
              title="Mundur 5 Detik (Ketuk 2x = 10 Detik)"
            >
              <svg
                className="w-3.5 h-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" />
              </svg>
              <span>5s</span>
            </button>

            {/* 3. Hero Play / Pause Circle (54x54px) */}
            <button
              type="button"
              id="btnPlay"
              onClick={onTogglePlay}
              className="w-[54px] h-[54px] rounded-full flex items-center justify-center text-slate-950 transition transform active:scale-95 shadow-xl"
              style={{
                background:
                  'linear-gradient(135deg, var(--viz-primary), var(--viz-secondary))',
                boxShadow: '0 0 24px var(--viz-primary)',
              }}
              title="Play / Pause"
            >
              <svg
                id="iconPlay"
                className={`${isPlaying ? 'hidden' : ''} w-6 h-6 ml-0.5`}
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M8 5v14l11-7z" />
              </svg>
              <svg
                id="iconPause"
                className={`${isPlaying ? '' : 'hidden'} w-6 h-6`}
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
              </svg>
            </button>

            {/* 4. Forward +5s */}
            <button
              type="button"
              onClick={() => onSkip(5)}
              className="h-11 px-3.5 rounded-full flex items-center gap-1 bg-white/10 hover:bg-white/20 active:scale-95 text-xs font-semibold text-white/90 border border-white/10 transition"
              title="Maju 5 Detik (Ketuk 2x = 10 Detik)"
            >
              <span>5s</span>
              <svg
                className="w-3.5 h-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M13 17l5-5-5-5M6 17l5-5-5-5" />
              </svg>
            </button>

            {/* 5. Lyrics Toggle (44x44px) */}
            <button
              type="button"
              id="btnLyrics"
              onClick={onToggleLyrics}
              className={
                !track.hasLyrics
                  ? 'w-11 h-11 rounded-full flex items-center justify-center bg-white/5 text-white/20 border border-white/5 cursor-not-allowed transition'
                  : lyricsOn
                    ? 'w-11 h-11 rounded-full flex items-center justify-center bg-white/15 text-white border border-white/25 transition'
                    : 'w-11 h-11 rounded-full flex items-center justify-center bg-white/5 text-white/40 border border-white/10 transition'
              }
              title={
                !track.hasLyrics
                  ? 'Lagu instrumental (Tanpa lirik)'
                  : 'Tampilkan / Sembunyikan Lirik'
              }
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </button>
          </div>

          {/* Instant < > Visual Style Switcher + Studio Drawer Trigger + Quick Color */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onStepStyle(-1)}
              className="w-10 h-10 rounded-2xl flex items-center justify-center bg-white/10 hover:bg-white/20 active:scale-95 text-white border border-white/15 transition flex-shrink-0"
              title="Gaya Sebelumnya"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>

            <button
              type="button"
              onClick={onOpenSheet}
              className="h-10 flex-1 min-w-0 px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-between gap-2 transition"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  id="activeTagBadge"
                  className="text-xs px-1.5 py-0.5 rounded-md font-bold text-slate-950 whitespace-nowrap"
                  style={{ background: 'var(--viz-primary)' }}
                >
                  {activeStyle.tag}
                </span>
                <span
                  id="activeStyleLabel"
                  className="text-xs font-semibold text-white truncate"
                >
                  {activeStyle.name}
                </span>
              </div>
              <svg
                className="w-3.5 h-3.5 text-white/70 flex-shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              >
                <path d="M18 15l-6-6-6 6" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => onStepStyle(1)}
              className="w-10 h-10 rounded-2xl flex items-center justify-center bg-white/10 hover:bg-white/20 active:scale-95 text-white border border-white/15 transition flex-shrink-0"
              title="Gaya Berikutnya"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              >
                <path d="M9 18l6-6-6-6" />
              </svg>
            </button>

            <button
              type="button"
              onClick={onCyclePalette}
              className="w-10 h-10 rounded-2xl flex items-center justify-center bg-white/10 hover:bg-white/20 border border-white/15 transition flex-shrink-0"
              title="Ganti Tema Warna"
            >
              <span
                className="w-4 h-4 rounded-full inline-block border border-white/60"
                style={{
                  background:
                    'linear-gradient(135deg, var(--viz-primary), var(--viz-secondary))',
                }}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
