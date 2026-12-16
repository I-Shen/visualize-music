import React from 'react';

interface TopPasteBarProps {
  urlInput: string;
  onUrlChange: (val: string) => void;
  inputFocused: boolean;
  topBarHidden: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onFocusChange: (focused: boolean) => void;
  onClearInput: () => void;
  onOneTapPaste: () => void;
  onSubmitUrl: () => void;
  onEnterCleanMode: () => void;
}

export const TopPasteBar: React.FC<TopPasteBarProps> = ({
  urlInput,
  onUrlChange,
  inputFocused,
  topBarHidden,
  inputRef,
  onFocusChange,
  onClearInput,
  onOneTapPaste,
  onSubmitUrl,
  onEnterCleanMode,
}) => {
  return (
    <div
      id="topBarZone"
      className="flex items-center gap-2 transition-all duration-500 w-full max-w-[720px] mx-auto"
      style={{
        opacity: topBarHidden ? 0 : 1,
        transform: topBarHidden ? 'translateY(-12px)' : 'translateY(0)',
        pointerEvents: topBarHidden ? 'none' : 'auto',
      }}
    >
      <div className="flex-1 min-w-0 flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-2xl bg-slate-950/65 backdrop-blur-xl border border-white/15 shadow-lg">
        {/* 1-Tap Clipboard Paste Icon Button */}
        <button
          type="button"
          onClick={onOneTapPaste}
          className="w-8 h-8 rounded-xl flex items-center justify-center bg-white/10 hover:bg-white/20 text-white/90 transition flex-shrink-0"
          title="1-Tap Tempel Link Baru"
        >
          <svg
            className="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <rect x="9" y="9" width="13" height="13" rx="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        </button>

        <input
          ref={inputRef}
          id="ytInput"
          type="text"
          value={urlInput}
          onChange={(e) => onUrlChange(e.target.value)}
          onFocus={() => onFocusChange(true)}
          onBlur={() => onFocusChange(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
              onSubmitUrl();
            }
          }}
          placeholder="Tempel link YouTube..."
          className="bg-transparent text-white placeholder-white/40 text-xs flex-1 min-w-0 px-1 focus:outline-none"
        />

        {/* Anti-Flicker Clear Button (onPointerDown preventDefault) */}
        <button
          type="button"
          id="btnClearInput"
          onPointerDown={(e) => {
            e.preventDefault();
            onClearInput();
          }}
          className={
            inputFocused
              ? 'w-7 h-7 rounded-lg flex items-center justify-center text-white/60 hover:text-white text-xs flex-shrink-0'
              : 'hidden'
          }
          title="Bersihkan"
        >
          ✕
        </button>

        <button
          type="button"
          onClick={() => {
            inputRef.current?.blur();
            onSubmitUrl();
          }}
          className="h-8 px-3 rounded-xl text-xs font-bold transition shadow-md whitespace-nowrap flex-shrink-0"
          style={{
            background:
              'linear-gradient(135deg, var(--viz-primary), var(--viz-secondary))',
            color: '#050814',
          }}
        >
          Putar
        </button>
      </div>

      <button
        type="button"
        onClick={onEnterCleanMode}
        className="w-11 h-11 rounded-2xl flex items-center justify-center bg-slate-950/65 hover:bg-white/15 text-white/80 border border-white/15 backdrop-blur-xl transition flex-shrink-0"
        title="Layar Penuh"
      >
        <svg
          className="w-4 h-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
        </svg>
      </button>
    </div>
  );
};
