import React from 'react';

interface LyricsOverlayProps {
  inputFocused: boolean;
  showReset3D: boolean;
  onResetCamera: () => void;
  hasLyrics: boolean;
  lyricsOn: boolean;
  lyricCurr: string;
  lyricNext: string;
}

export const LyricsOverlay: React.FC<LyricsOverlayProps> = ({
  inputFocused,
  showReset3D,
  onResetCamera,
  hasLyrics,
  lyricsOn,
  lyricCurr,
  lyricNext,
}) => {
  const showLyrics = hasLyrics && lyricsOn;

  return (
    <div
      id="middleZone"
      className="flex-1 min-h-0 flex flex-col justify-end items-center px-2 pb-3 transition-opacity duration-200 w-full max-w-[720px] mx-auto"
      style={{ opacity: inputFocused ? 0 : 1 }}
    >
      {/* Reset 3D Button (Only shown after user rotates/zooms 3D camera) */}
      <button
        type="button"
        id="btnReset3D"
        onClick={onResetCamera}
        className={
          showReset3D
            ? 'pointer-events-auto mb-auto mt-2 px-3.5 py-1.5 rounded-full text-xs font-medium bg-slate-950/60 hover:bg-white/15 text-white/85 border border-white/15 backdrop-blur-md transition'
            : 'hidden'
        }
      >
        Reset Sudut 3D
      </button>

      {/* Pure Lyrics Zone (Collapses cleanly when track has no lyrics) */}
      <div
        id="lyricsZone"
        className="w-full text-center space-y-1 transition-all duration-300"
        style={{ display: showLyrics ? 'block' : 'none' }}
      >
        <p
          id="lyricCurr"
          className="text-sm font-bold text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)] tracking-wide truncate px-2"
        >
          {lyricCurr}
        </p>
        <p
          id="lyricNext"
          className="text-xs text-white/45 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)] truncate px-4"
        >
          {lyricNext}
        </p>
      </div>
    </div>
  );
};
