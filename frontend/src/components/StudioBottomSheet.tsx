import React, { useState } from 'react';
import { PALETTES, SPEED_OPTIONS, STYLES_CATALOG } from '../constants';
import type {
  LibFilter,
  Palette,
  SheetTab,
  StyleId,
  TrackItem,
} from '../types';
import { formatTime } from './PlayerDock';

interface StudioBottomSheetProps {
  open: boolean;
  activeTab: SheetTab;
  styleId: StyleId;
  palette: Palette;
  sensitivity: number;
  speed: number;
  bassGain: number;
  vocalEqGain: number;
  tracks: TrackItem[];
  currentTrackIdx: number;
  libFilter: LibFilter;
  backendUrl: string;
  onClose: () => void;
  onSwitchTab: (tab: SheetTab) => void;
  onSelectStyle: (id: StyleId) => void;
  onSelectPalette: (idx: number) => void;
  onCustomColor: (which: 'obj' | 'bg', hex: string) => void;
  onSensitivityChange: (val: number) => void;
  onSpeedChange: (spd: number) => void;
  onBassChange: (db: number) => void;
  onVocalEqChange: (db: number) => void;
  onLibFilterChange: (f: LibFilter) => void;
  onClearHistory: () => void;
  onSelectTrack: (idx: number) => void;
  onToggleTrackFav: (idx: number) => void;
  onSaveBackendUrl: (url: string) => void;
}

export const StudioBottomSheet: React.FC<StudioBottomSheetProps> = ({
  open,
  activeTab,
  styleId,
  palette,
  sensitivity,
  speed,
  bassGain,
  vocalEqGain,
  tracks,
  currentTrackIdx,
  libFilter,
  backendUrl,
  onClose,
  onSwitchTab,
  onSelectStyle,
  onSelectPalette,
  onCustomColor,
  onSensitivityChange,
  onSpeedChange,
  onBassChange,
  onVocalEqChange,
  onLibFilterChange,
  onClearHistory,
  onSelectTrack,
  onToggleTrackFav,
  onSaveBackendUrl,
}) => {
  const [backendDraft, setBackendDraft] = useState(backendUrl);
  const [backendSaved, setBackendSaved] = useState(false);

  const filteredTracks = tracks
    .map((t, idx) => ({ t, idx }))
    .filter(({ t }) => (libFilter === 'fav' ? t.fav : true));

  const tabs: { id: SheetTab; label: string }[] = [
    { id: 'styles', label: 'Visual & Warna' },
    { id: 'audio', label: 'Audio & EQ' },
    { id: 'library', label: 'Koleksi' },
  ];

  return (
    <>
      {/* Backdrop */}
      <div
        id="sheetBackdrop"
        onClick={onClose}
        className={`${
          open ? '' : 'hidden'
        } absolute inset-0 z-30 bg-black/60 backdrop-blur-xs`}
      />

      {/* Slide-Up Sheet */}
      <div
        id="bottomSheet"
        className={`absolute inset-x-0 bottom-0 z-40 bg-slate-900/95 backdrop-blur-2xl border-t border-white/20 rounded-t-[30px] transition-transform duration-300 ${
          open ? 'translate-y-0' : 'translate-y-full'
        } flex flex-col shadow-2xl max-w-[720px] mx-auto`}
        style={{ maxHeight: '78%' }}
      >
        <div className="pt-2.5 px-3.5 pb-2.5 border-b border-white/10 space-y-2.5">
          <div className="w-10 h-1 rounded-full bg-white/25 mx-auto" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {tabs.map((tb) => {
                const isActive = activeTab === tb.id;
                return (
                  <button
                    key={tb.id}
                    type="button"
                    id={`tabBtn_${tb.id}`}
                    onClick={() => onSwitchTab(tb.id)}
                    className={
                      isActive
                        ? 'px-3.5 py-1.5 rounded-xl text-xs font-bold text-slate-950 whitespace-nowrap transition'
                        : 'px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white/10 text-white/75 whitespace-nowrap transition'
                    }
                    style={isActive ? { background: palette.primary } : undefined}
                  >
                    {tb.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 text-white text-xs flex-shrink-0"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="sheet-scroll p-4 space-y-4 text-white text-xs">
          {/* TAB 1: VISUAL & WARNA */}
          <div
            id="tabPanel_styles"
            className={activeTab === 'styles' ? 'space-y-4' : 'hidden'}
          >
            <div id="styleGrid" className="grid grid-cols-2 gap-2">
              {STYLES_CATALOG.map((s) => {
                const active = s.id === styleId;
                const badgeCls =
                  s.tag === '3D'
                    ? 'bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/30'
                    : 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/30';
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onSelectStyle(s.id)}
                    className={
                      active
                        ? 'p-3 rounded-2xl border border-white/45 bg-white/15 text-left transition shadow-md'
                        : 'p-3 rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 text-left transition'
                    }
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-xs font-semibold ${badgeCls}`}
                      >
                        {s.tag}
                      </span>
                      {active && (
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      )}
                    </div>
                    <div className="text-xs font-bold text-white truncate">
                      {s.name}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5 pt-3 border-t border-white/10">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="font-semibold text-white/85">
                  Tema &amp; Kustom Warna
                </span>
                <div className="flex items-center gap-1.5">
                  <label className="flex items-center gap-1.5 bg-white/10 hover:bg-white/15 px-2.5 py-1 rounded-xl cursor-pointer border border-white/10">
                    <span>Objek</span>
                    <input
                      id="customObjColor"
                      type="color"
                      value={palette.primary}
                      onChange={(e) => onCustomColor('obj', e.target.value)}
                      className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 bg-white/10 hover:bg-white/15 px-2.5 py-1 rounded-xl cursor-pointer border border-white/10">
                    <span>Latar</span>
                    <input
                      id="customBgColor"
                      type="color"
                      value={palette.bg}
                      onChange={(e) => onCustomColor('bg', e.target.value)}
                      className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
              </div>
              <div
                id="paletteRow"
                className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
              >
                {PALETTES.map((p, idx) => {
                  const active = palette.name === p.name;
                  return (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => onSelectPalette(idx)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border ${
                        active
                          ? 'border-white/50 bg-white/15 font-bold'
                          : 'border-white/10 bg-white/5'
                      } whitespace-nowrap transition`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full inline-block"
                        style={{
                          background: `linear-gradient(135deg, ${p.primary}, ${p.secondary})`,
                        }}
                      />
                      <span>{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white/85">
                  Sensitivitas Gerak
                </span>
                <span id="sensReadout" className="font-mono text-white/85">
                  {sensitivity.toFixed(1)}x
                </span>
              </div>
              <input
                id="sensSlider"
                type="range"
                min={0.5}
                max={2.5}
                step={0.1}
                value={sensitivity}
                onChange={(e) => onSensitivityChange(parseFloat(e.target.value))}
                className="neon-range"
              />
            </div>
          </div>

          {/* TAB 2: AUDIO & EQ */}
          <div
            id="tabPanel_audio"
            className={activeTab === 'audio' ? 'space-y-4' : 'hidden'}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white/85">
                  Kecepatan Putar
                </span>
                <span id="speedReadout" className="font-mono text-white/85">
                  {speed}x
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {SPEED_OPTIONS.map((opt) => {
                  const active = speed === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onSpeedChange(opt.value)}
                      className={
                        active
                          ? 'speed-btn py-2.5 rounded-xl bg-white text-slate-950 font-bold'
                          : 'speed-btn py-2.5 rounded-xl bg-white/10 hover:bg-white/15 font-medium'
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 pt-3 border-t border-white/10">
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-white/80">Bass Boost</span>
                  <span id="bassReadout" className="font-mono text-white">
                    {(bassGain >= 0 ? '+' : '') + bassGain} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={14}
                  step={1}
                  value={bassGain}
                  onChange={(e) => onBassChange(parseInt(e.target.value, 10))}
                  className="neon-range"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-white/80">Vokal &amp; Treble</span>
                  <span id="vocalEqReadout" className="font-mono text-white">
                    {(vocalEqGain >= 0 ? '+' : '') + vocalEqGain} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={12}
                  step={1}
                  value={vocalEqGain}
                  onChange={(e) => onVocalEqChange(parseInt(e.target.value, 10))}
                  className="neon-range"
                />
              </div>
            </div>

            {/* Collapsible Server Backend URL setting */}
            <details className="pt-3 border-t border-white/10">
              <summary className="cursor-pointer text-white/60 hover:text-white/85 font-medium select-none">
                Pengaturan Server Stream
              </summary>
              <div className="mt-2.5 flex items-center gap-1.5">
                <input
                  type="url"
                  value={backendDraft}
                  onChange={(e) => {
                    setBackendDraft(e.target.value);
                    setBackendSaved(false);
                  }}
                  placeholder="https://...hf.space"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-white text-xs focus:outline-none focus:border-white/40"
                />
                <button
                  type="button"
                  onClick={() => {
                    onSaveBackendUrl(backendDraft);
                    setBackendSaved(true);
                    window.setTimeout(() => setBackendSaved(false), 1800);
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-bold text-slate-950 whitespace-nowrap"
                  style={{ background: palette.primary }}
                >
                  {backendSaved ? 'Tersimpan' : 'Simpan'}
                </button>
              </div>
            </details>
          </div>

          {/* TAB 3: KOLEKSI */}
          <div
            id="tabPanel_library"
            className={activeTab === 'library' ? 'space-y-3' : 'hidden'}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center p-0.5 rounded-xl bg-white/10 border border-white/10">
                <button
                  type="button"
                  id="filterAllBtn"
                  onClick={() => onLibFilterChange('all')}
                  className={
                    libFilter === 'all'
                      ? 'px-3 py-1 rounded-lg text-xs font-bold bg-white text-slate-950 transition'
                      : 'px-3 py-1 rounded-lg text-xs font-semibold text-white/75 hover:text-white transition'
                  }
                >
                  Semua
                </button>
                <button
                  type="button"
                  id="filterFavBtn"
                  onClick={() => onLibFilterChange('fav')}
                  className={
                    libFilter === 'fav'
                      ? 'px-3 py-1 rounded-lg text-xs font-bold bg-amber-300 text-slate-950 transition'
                      : 'px-3 py-1 rounded-lg text-xs font-semibold text-white/75 hover:text-white transition'
                  }
                >
                  ★ Favorit
                </button>
              </div>
              <button
                type="button"
                onClick={onClearHistory}
                className="px-2.5 py-1.5 rounded-xl text-xs text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 transition"
              >
                Bersihkan Riwayat
              </button>
            </div>

            <div id="libraryList" className="space-y-2">
              {filteredTracks.length === 0 ? (
                <div className="py-6 text-center text-white/45 text-xs">
                  Belum ada lagu yang ditandai ★ Favorit
                </div>
              ) : (
                filteredTracks.map(({ t, idx }) => {
                  const active = idx === currentTrackIdx;
                  return (
                    <div
                      key={t.id}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl border ${
                        active
                          ? 'border-white/40 bg-white/15'
                          : 'border-white/10 bg-white/5'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectTrack(idx)}
                        className="text-left flex-1 min-w-0 py-0.5"
                      >
                        <div className="font-bold text-white truncate">
                          {active ? '▶ ' : ''}
                          {t.title}
                        </div>
                        <div className="text-xs text-white/50 truncate mt-0.5">
                          {t.artist} • {formatTime(t.duration)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTrackFav(idx);
                        }}
                        className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-white/10 text-amber-300 text-sm flex-shrink-0"
                        title="Favorit"
                      >
                        {t.fav ? '★' : '☆'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
