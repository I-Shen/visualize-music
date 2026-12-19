import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MusicAudioEngine } from './audio/audioEngine';
import { LyricsOverlay } from './components/LyricsOverlay';
import { PlayerDock } from './components/PlayerDock';
import { StudioBottomSheet } from './components/StudioBottomSheet';
import { TopPasteBar } from './components/TopPasteBar';
import { DSP_PRESETS, PALETTES, STYLES_CATALOG } from './constants';
import {
  buildStreamUrl,
  checkBackendHealth,
  extractYouTubeVideoId,
  fetchVocalCurve,
  fetchYouTubeMetadata,
  fetchYouTubeOEmbedMetadata,
  isDemoTrackUrl,
  isDirectAudioUrl,
  isYouTubeUrl,
} from './services/backendApi';
import { fetchSyncedLyrics } from './services/lrclibApi';
import {
  clampDarkStageHex,
  extractPaletteFromThumbnail,
} from './storage/autoColor';
import {
  getDefaultDspConfig,
  getDefaultPalette,
  loadBackendUrl,
  loadStoredPrefs,
  loadStoredTracks,
  saveBackendUrl,
  saveStoredPrefs,
  saveStoredTracks,
} from './storage/libraryStore';
import type {
  DspConfig,
  DspProfileId,
  LibFilter,
  Palette,
  ReactMode,
  SheetTab,
  StyleId,
  TrackItem,
} from './types';
import { VisualizerEngine, type CameraState } from './visualizers/visualizerEngine';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export default function App() {
  const savedPrefs = useMemo(() => loadStoredPrefs(), []);

  const [tracks, setTracks] = useState<TrackItem[]>(() => loadStoredTracks());
  const [currentTrackIdx, setCurrentTrackIdx] = useState(0);
  const [urlInput, setUrlInput] = useState(() => loadStoredTracks()[0]?.url || '');

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [repeat, setRepeat] = useState(savedPrefs.repeat ?? true);
  const [lyricsOn, setLyricsOn] = useState(savedPrefs.lyricsOn ?? true);
  const [libFilter, setLibFilter] = useState<LibFilter>('all');
  const [reactMode, setReactMode] = useState<ReactMode>('beat');
  const [vocalReady, setVocalReady] = useState(true);

  const [styleId, setStyleId] = useState<StyleId>(
    savedPrefs.styleId ?? 'bars2d'
  );
  const [paletteIdx, setPaletteIdx] = useState(savedPrefs.paletteIdx ?? 0);
  const [palette, setPalette] = useState<Palette>(
    savedPrefs.palette ?? getDefaultPalette()
  );

  const [sensitivity, setSensitivity] = useState(savedPrefs.sensitivity ?? 1.3);
  const [dspConfig, setDspConfig] = useState<DspConfig>(
    savedPrefs.dsp ?? getDefaultDspConfig()
  );
  const [isTabCapturing, setIsTabCapturing] = useState(false);
  const canTabCapture = useMemo(() => MusicAudioEngine.supportsTabCapture(), []);
  const [speed, setSpeed] = useState(savedPrefs.speed ?? 1.0);
  const [bassGain, setBassGain] = useState(savedPrefs.bassGain ?? 4);
  const [vocalEqGain, setVocalEqGain] = useState(savedPrefs.vocalEqGain ?? 2);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<SheetTab>('styles');
  const [cleanMode, setCleanMode] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [topBarHidden, setTopBarHidden] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [camMoved, setCamMoved] = useState(false);
  const [backendUrl, setBackendUrl] = useState(() => loadBackendUrl());

  // Double-tap / button skip badge state
  const [skipBadge, setSkipBadge] = useState<{
    side: 'left' | 'right';
    label: string;
    key: number;
  } | null>(null);

  // Refs for animation loop & gesture engine (avoid stale closures & re-renders)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<MusicAudioEngine | null>(null);
  const vizRef = useRef<VisualizerEngine | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const cameraRef = useRef<CameraState>({ rotX: 0.32, rotY: 0.42, zoom: 1.0 });
  const currentTimeRef = useRef(0);
  // Absolute monotonic clock anchor (zero drift across tab switches, seeks, pause, buffering, speed changes)
  const anchorTrackSecRef = useRef(0);
  const anchorWallMsRef = useRef(performance.now());
  const bufferingRef = useRef(false);
  const isPlayingRef = useRef(false);
  const repeatRef = useRef(repeat);
  const speedRef = useRef(speed);
  const sensitivityRef = useRef(sensitivity);
  const reactModeRef = useRef<ReactMode>(reactMode);
  const vocalReadyRef = useRef(vocalReady);
  const styleIdRef = useRef<StyleId>(styleId);
  const paletteRef = useRef<Palette>(palette);
  const inputFocusedRef = useRef(false);
  const topBarHiddenRef = useRef(false);
  const tracksRef = useRef(tracks);
  const currentTrackIdxRef = useRef(currentTrackIdx);
  const sampleClipboardIdxRef = useRef(1);

  const topBarIdleTimerRef = useRef<number | null>(null);
  const vocalTimerRef = useRef<number | null>(null);
  const vocalAbortRef = useRef<AbortController | null>(null);
  const skipAccumRef = useRef(0);
  const skipResetTimerRef = useRef<number | null>(null);
  const blurTimerRef = useRef<number | null>(null);

  // Canvas pointer & pinch gesture refs
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map()
  );
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef(1.0);
  const isDraggingRef = useRef(false);
  const edgeBlockedRef = useRef(false);
  const ptrDownTimeRef = useRef(0);
  const ptrMovedDistRef = useRef(0);
  const lastPtrXRef = useRef(0);
  const lastPtrYRef = useRef(0);
  const lastTapTimeRef = useRef(0);
  const lastTapSideRef = useRef('');
  const singleTapTimerRef = useRef<number | null>(null);

  const resetClockAnchor = useCallback((trackSec: number, nowMs = performance.now()) => {
    const safeSec = Number.isFinite(trackSec) ? Math.max(0, trackSec) : 0;
    anchorTrackSecRef.current = safeSec;
    anchorWallMsRef.current = nowMs;
    currentTimeRef.current = safeSec;
  }, []);

  const readAbsoluteTime = useCallback(
    (nowMs = performance.now()): number => {
      const engine = audioRef.current;
      const engMode = engine?.getMode() ?? 'demo';

      if (engMode === 'stream') {
        const st = engine?.getStreamTime();
        if (st !== null && st !== undefined && Number.isFinite(st)) {
          resetClockAnchor(st, nowMs);
          return st;
        }
      }

      if (engMode === 'youtube') {
        const st = engine?.getStreamTime();
        if (st !== null && st !== undefined && Number.isFinite(st)) {
          // If playing & not buffering, keep anchor synced to real YouTube time whenever drift > 0.18s
          const rate = speedRef.current;
          const projected =
            isPlayingRef.current && !bufferingRef.current
              ? anchorTrackSecRef.current + ((nowMs - anchorWallMsRef.current) / 1000) * rate
              : anchorTrackSecRef.current;
          if (!isPlayingRef.current || bufferingRef.current || Math.abs(st - projected) > 0.18) {
            resetClockAnchor(st, nowMs);
            return st;
          }
          currentTimeRef.current = projected;
          return projected;
        }
      }

      if (!isPlayingRef.current || bufferingRef.current) {
        return anchorTrackSecRef.current;
      }

      const rate = engMode === 'tabCapture' ? 1.0 : speedRef.current;
      const elapsedSec = Math.max(0, (nowMs - anchorWallMsRef.current) / 1000);
      const absSec = anchorTrackSecRef.current + elapsedSec * rate;
      currentTimeRef.current = absSec;
      return absSec;
    },
    [resetClockAnchor]
  );

  // Sync refs with React state
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    repeatRef.current = repeat;
  }, [repeat]);
  useEffect(() => {
    // Re-anchor at current exact time BEFORE changing playback speed to prevent retroactive time jumps
    const exactNow = readAbsoluteTime();
    speedRef.current = speed;
    resetClockAnchor(exactNow);
    audioRef.current?.setSpeed(speed);
  }, [speed, readAbsoluteTime, resetClockAnchor]);
  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);
  useEffect(() => {
    reactModeRef.current = reactMode;
  }, [reactMode]);
  useEffect(() => {
    vocalReadyRef.current = vocalReady;
  }, [vocalReady]);
  useEffect(() => {
    styleIdRef.current = styleId;
  }, [styleId]);
  useEffect(() => {
    paletteRef.current = palette;
  }, [palette]);
  useEffect(() => {
    inputFocusedRef.current = inputFocused;
  }, [inputFocused]);
  useEffect(() => {
    topBarHiddenRef.current = topBarHidden;
  }, [topBarHidden]);
  useEffect(() => {
    tracksRef.current = tracks;
    saveStoredTracks(tracks);
  }, [tracks]);
  useEffect(() => {
    currentTrackIdxRef.current = currentTrackIdx;
  }, [currentTrackIdx]);

  useEffect(() => {
    audioRef.current?.setDspConfig(dspConfig);
  }, [dspConfig]);

  // Persist user prefs
  useEffect(() => {
    saveStoredPrefs({
      styleId,
      palette,
      paletteIdx,
      sensitivity,
      speed,
      bassGain,
      vocalEqGain,
      repeat,
      lyricsOn,
      dsp: dspConfig,
    });
  }, [
    styleId,
    palette,
    paletteIdx,
    sensitivity,
    speed,
    bassGain,
    vocalEqGain,
    repeat,
    lyricsOn,
    dspConfig,
  ]);

  // Initialize Audio & Visualizer Engines once
  if (!audioRef.current) {
    audioRef.current = new MusicAudioEngine();
  }
  if (!vizRef.current) {
    vizRef.current = new VisualizerEngine();
  }

  // Wake Lock API helper (PRD Pengaman #6)
  const updateWakeLock = useCallback((shouldHold: boolean) => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) return;
    if (shouldHold && !wakeLockRef.current) {
      nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          wakeLockRef.current = sentinel;
        })
        .catch(() => {});
    } else if (!shouldHold && wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, []);

  // Top Bar 4s Auto-Hide & Toggle
  const hideTopBarNow = useCallback(() => {
    if (inputFocusedRef.current) return;
    if (topBarIdleTimerRef.current) {
      window.clearTimeout(topBarIdleTimerRef.current);
      topBarIdleTimerRef.current = null;
    }
    setTopBarHidden(true);
  }, []);

  const resetTopBarAutoHide = useCallback(() => {
    setTopBarHidden(false);
    if (topBarIdleTimerRef.current) {
      window.clearTimeout(topBarIdleTimerRef.current);
      topBarIdleTimerRef.current = null;
    }
    if (isPlayingRef.current && !inputFocusedRef.current) {
      topBarIdleTimerRef.current = window.setTimeout(() => {
        if (isPlayingRef.current && !inputFocusedRef.current) {
          hideTopBarNow();
        }
      }, 4000);
    }
  }, [hideTopBarNow]);

  const toggleTopBarVisibility = useCallback(() => {
    if (topBarHiddenRef.current) {
      resetTopBarAutoHide();
    } else {
      hideTopBarNow();
    }
  }, [hideTopBarNow, resetTopBarAutoHide]);

  // Global pointer release (PRD Pengaman #7) & visibilitychange Wake Lock + absolute clock resync
  useEffect(() => {
    const closeScrub = () => setScrubbing(false);
    const resyncNow = () => {
      const synced = readAbsoluteTime(performance.now());
      setCurrentTime(synced);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        resyncNow();
        if (isPlayingRef.current) {
          wakeLockRef.current = null;
          updateWakeLock(true);
        }
      }
    };
    window.addEventListener('pointerup', closeScrub);
    window.addEventListener('pointercancel', closeScrub);
    window.addEventListener('touchend', closeScrub);
    window.addEventListener('focus', resyncNow);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('pointerup', closeScrub);
      window.removeEventListener('pointercancel', closeScrub);
      window.removeEventListener('touchend', closeScrub);
      window.removeEventListener('focus', resyncNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [readAbsoluteTime, updateWakeLock]);

  // Wire stream callbacks
  useEffect(() => {
    const engine = audioRef.current;
    if (!engine) return;
    engine.setBassGain(bassGain);
    engine.setVocalEqGain(vocalEqGain);
    engine.setSpeed(speed);

    engine.onStreamEnded = () => {
      bufferingRef.current = false;
      if (repeatRef.current) {
        resetClockAnchor(0);
        setCurrentTime(0);
        engine.seek(0);
        engine.setPlaying(true);
      } else {
        resetClockAnchor(0);
        setCurrentTime(0);
        isPlayingRef.current = false;
        setIsPlaying(false);
        engine.setPlaying(false);
        updateWakeLock(false);
        resetTopBarAutoHide();
      }
    };

    engine.onTimeSync = (timeSec) => {
      resetClockAnchor(timeSec);
      setCurrentTime(timeSec);
    };

    engine.onBufferingChange = (isBuf) => {
      const exactNow = readAbsoluteTime();
      bufferingRef.current = isBuf;
      resetClockAnchor(exactNow);
    };

    engine.onStreamDuration = (dur) => {
      const idx = currentTrackIdxRef.current;
      setTracks((prev) =>
        prev.map((t, i) =>
          i === idx && Math.abs(t.duration - dur) > 1
            ? { ...t, duration: Math.round(dur) }
            : t
        )
      );
    };

    engine.onStreamError = () => {
      // Do not fall back to fake demo beats on external audio error
      const exactNow = readAbsoluteTime();
      bufferingRef.current = false;
      resetClockAnchor(exactNow);
      isPlayingRef.current = false;
      setIsPlaying(false);
      updateWakeLock(false);
      resetTopBarAutoHide();
    };

    engine.onExternalPlayingChange = (playing) => {
      const exactNow = readAbsoluteTime();
      isPlayingRef.current = playing;
      resetClockAnchor(exactNow);
      setIsPlaying(playing);
      updateWakeLock(playing);
    };

    engine.onTabCaptureEnded = () => {
      setIsTabCapturing(false);
      bufferingRef.current = false;
      resetClockAnchor(0);
      isPlayingRef.current = false;
      setIsPlaying(false);
      updateWakeLock(false);
      resetTopBarAutoHide();
    };
  }, [bassGain, vocalEqGain, speed, readAbsoluteTime, resetClockAnchor, resetTopBarAutoHide, updateWakeLock]);

  // Cleanup audio engine on unmount
  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      if (topBarIdleTimerRef.current) window.clearTimeout(topBarIdleTimerRef.current);
      if (vocalTimerRef.current) window.clearTimeout(vocalTimerRef.current);
      if (skipResetTimerRef.current) window.clearTimeout(skipResetTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      vocalAbortRef.current?.abort();
    };
  }, []);

  // Main Animation Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cw = window.innerWidth;
    let ch = window.innerHeight;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cw = rect.width || window.innerWidth;
      ch = rect.height || window.innerHeight;
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSync = 0;

    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const secNow = now * 0.001;

      const tr = tracksRef.current[currentTrackIdxRef.current] ?? tracksRef.current[0];
      const engine = audioRef.current!;
      const viz = vizRef.current!;

      if (isPlayingRef.current && tr) {
        const engMode = engine.getMode();
        let absTime = readAbsoluteTime(now);

        if (engMode === 'demo' && tr.duration > 0 && absTime >= tr.duration) {
          if (repeatRef.current) {
            absTime = absTime % tr.duration;
            resetClockAnchor(absTime, now);
          } else {
            absTime = 0;
            resetClockAnchor(0, now);
            isPlayingRef.current = false;
            setIsPlaying(false);
            engine.setPlaying(false);
            updateWakeLock(false);
            resetTopBarAutoHide();
          }
        }

        if (now - lastUiSync > 90) {
          lastUiSync = now;
          setCurrentTime(absTime);
        }
      }

      if (tr) {
        const frame = engine.sampleFrame(
          secNow,
          dt,
          currentTimeRef.current,
          tr,
          reactModeRef.current,
          vocalReadyRef.current,
          sensitivityRef.current
        );

        viz.render(ctx, cw, ch, {
          styleId: styleIdRef.current,
          palette: paletteRef.current,
          activeEnergy: frame.activeEnergy,
          beatFlux: frame.beatFlux,
          centroid: frame.centroid,
          stereoBalance: frame.stereoBalance,
          freqBins: frame.freqBins,
          isPlaying: isPlayingRef.current,
          currentTime: currentTimeRef.current,
          secNow,
          dt,
          camera: cameraRef.current,
        });
      }

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [readAbsoluteTime, resetClockAnchor, resetTopBarAutoHide, updateWakeLock]);

  // --- ACTIONS ---
  const triggerDemoVocalShimmer = useCallback(() => {
    setVocalReady(false);
    if (vocalTimerRef.current) window.clearTimeout(vocalTimerRef.current);
    vocalTimerRef.current = window.setTimeout(() => {
      setVocalReady(true);
    }, 3200);
  }, []);

  const applyPaletteByIdx = useCallback((idx: number) => {
    const safeIdx = ((idx % PALETTES.length) + PALETTES.length) % PALETTES.length;
    setPaletteIdx(safeIdx);
    setPalette({ ...PALETTES[safeIdx] });
  }, []);

  const togglePlay = useCallback(() => {
    const engine = audioRef.current!;
    engine.unlock();
    const exactNow = readAbsoluteTime();
    const next = !isPlayingRef.current;
    isPlayingRef.current = next;
    bufferingRef.current = false;
    resetClockAnchor(exactNow);
    setIsPlaying(next);
    engine.setPlaying(next);
    updateWakeLock(next);
    resetTopBarAutoHide();
  }, [readAbsoluteTime, resetClockAnchor, resetTopBarAutoHide, updateWakeLock]);

  const accumulatingSkip = useCallback(
    (delta: number) => {
      const tr = tracksRef.current[currentTrackIdxRef.current];
      if (!tr) return;
      const exactNow = readAbsoluteTime();
      const nextTime = Math.max(0, Math.min(tr.duration, exactNow + delta));
      resetClockAnchor(nextTime);
      setCurrentTime(nextTime);
      audioRef.current?.seek(nextTime);

      const sameDir = skipAccumRef.current * delta > 0;
      skipAccumRef.current = sameDir ? skipAccumRef.current + delta : delta;

      const side: 'left' | 'right' = delta < 0 ? 'left' : 'right';
      const label =
        delta < 0
          ? `↺ ${skipAccumRef.current}s`
          : `+${skipAccumRef.current}s ↻`;

      setSkipBadge({ side, label, key: Date.now() });

      if (skipResetTimerRef.current) {
        window.clearTimeout(skipResetTimerRef.current);
      }
      skipResetTimerRef.current = window.setTimeout(() => {
        skipAccumRef.current = 0;
        setSkipBadge(null);
      }, 650);
    },
    [readAbsoluteTime, resetClockAnchor]
  );

  const startRealYouTubeFlow = useCallback(
    async (ytUrl: string, trackId: string, fallbackPaletteIdx: number) => {
      const engine = audioRef.current!;
      vocalAbortRef.current?.abort();
      const abortCtrl = new AbortController();
      vocalAbortRef.current = abortCtrl;

      setVocalReady(false);
      if (vocalTimerRef.current) window.clearTimeout(vocalTimerRef.current);

      // Direct audio file link (.mp3, .m4a, .wav, etc.)
      if (isDirectAudioUrl(ytUrl)) {
        engine.loadStream(ytUrl, null);
        engine.setPlaying(true);
        setVocalReady(true);
        return;
      }

      const videoId = extractYouTubeVideoId(ytUrl);
      // Stop any previous playback cleanly before checking backend so demo/iframe never overlaps
      engine.setPlaying(false);

      const backendOnline = await checkBackendHealth(backendUrl);
      if (abortCtrl.signal.aborted) return;

      const applyMetaAndLyrics = async (
        meta: {
          title: string;
          artist: string;
          duration: number;
          thumbnail: string;
        } | null
      ) => {
        if (abortCtrl.signal.aborted || !meta) return;

        setTracks((prev) =>
          prev.map((t) =>
            t.id === trackId
              ? {
                  ...t,
                  title: meta.title,
                  artist: meta.artist,
                  duration: meta.duration > 0 ? meta.duration : t.duration,
                  thumbnail: meta.thumbnail,
                }
              : t
          )
        );

        if (meta.thumbnail) {
          const extracted = await extractPaletteFromThumbnail(meta.thumbnail);
          if (!abortCtrl.signal.aborted) {
            if (extracted) {
              setPalette(extracted);
            } else {
              applyPaletteByIdx(fallbackPaletteIdx);
            }
          }
        }

        const lrcLines = await fetchSyncedLyrics(
          meta.title,
          meta.artist,
          meta.duration || 190
        );
        if (abortCtrl.signal.aborted) return;

        setTracks((prev) =>
          prev.map((t) =>
            t.id === trackId
              ? {
                  ...t,
                  hasLyrics: Boolean(lrcLines && lrcLines.length > 0),
                  lyrics:
                    lrcLines && lrcLines.length > 0
                      ? lrcLines
                      : [{ start: 0, end: 48, text: '', vocal: false }],
                }
              : t
          )
        );
      };

      if (backendOnline) {
        // Path A: Upgrade to Full Backend HTTP 206 Stream + AI Vocal Curve
        engine.loadStream(buildStreamUrl(backendUrl, ytUrl), videoId);
        engine.setPlaying(true);

        fetchYouTubeMetadata(backendUrl, ytUrl).then(async (meta) => {
          const resolved = meta ?? (await fetchYouTubeOEmbedMetadata(ytUrl));
          await applyMetaAndLyrics(resolved);
        });

        fetchVocalCurve(backendUrl, ytUrl, abortCtrl.signal).then((curveData) => {
          if (abortCtrl.signal.aborted) return;
          if (curveData) {
            engine.setVocalCurve(curveData);
          }
          setVocalReady(true);
        });
      } else if (videoId) {
        // Path B: Backend offline -> play real YouTube IFrame audio + oEmbed metadata + LRCLIB lyrics
        engine.loadYouTube(videoId);
        engine.setPlaying(true);
        fetchYouTubeOEmbedMetadata(ytUrl).then(async (meta) => {
          await applyMetaAndLyrics(meta);
          if (!abortCtrl.signal.aborted) {
            setVocalReady(true);
          }
        });
      } else {
        setVocalReady(true);
      }
    },
    [applyPaletteByIdx, backendUrl]
  );

  const loadAndPlayUrl = useCallback(
    (rawUrl: string) => {
      const val = rawUrl.trim();
      if (val.length < 5) return;

      const engine = audioRef.current!;
      engine.unlock();

      const existingIdx = tracksRef.current.findIndex((t) => t.url === val);
      let targetTrack: TrackItem;
      let nextIdx: number;

      if (existingIdx !== -1) {
        nextIdx = existingIdx;
        targetTrack = tracksRef.current[existingIdx];
      } else {
        const autoIdx = tracksRef.current.length % PALETTES.length;
        const isExternal = isYouTubeUrl(val) || isDirectAudioUrl(val);
        const demoFlag = isDemoTrackUrl(val) || !isExternal;
        const vid = extractYouTubeVideoId(val);
        targetTrack = {
          id: 'custom_' + Date.now(),
          title: vid ? 'Memuat YouTube...' : 'Audio Stream',
          artist: vid || val.slice(-16),
          url: val,
          bpm: 126,
          baseNote: 233.08,
          duration: 190,
          fav: false,
          autoPaletteIdx: autoIdx,
          hasLyrics: demoFlag,
          isDemo: demoFlag,
          lyrics: demoFlag
            ? tracksRef.current[0]?.lyrics || []
            : [{ start: 0, end: 48, text: '', vocal: false }],
        };
        setTracks((prev) => [targetTrack, ...prev]);
        nextIdx = 0;
      }

      setCurrentTrackIdx(nextIdx);
      currentTrackIdxRef.current = nextIdx;
      bufferingRef.current = false;
      resetClockAnchor(0);
      setCurrentTime(0);
      applyPaletteByIdx(targetTrack.autoPaletteIdx || 0);

      isPlayingRef.current = true;
      setIsPlaying(true);
      updateWakeLock(true);

      if (targetTrack.isDemo || isDemoTrackUrl(targetTrack.url)) {
        vocalAbortRef.current?.abort();
        engine.loadDemo();
        engine.setPlaying(true);
        triggerDemoVocalShimmer();
      } else {
        startRealYouTubeFlow(
          targetTrack.url,
          targetTrack.id,
          targetTrack.autoPaletteIdx || 0
        );
      }

      resetTopBarAutoHide();
    },
    [
      applyPaletteByIdx,
      resetClockAnchor,
      resetTopBarAutoHide,
      startRealYouTubeFlow,
      triggerDemoVocalShimmer,
      updateWakeLock,
    ]
  );

  const handleOneTapPaste = useCallback(() => {
    resetTopBarAutoHide();
    const fallbackCycle = () => {
      const list = tracksRef.current;
      if (list.length === 0) return;
      sampleClipboardIdxRef.current =
        (sampleClipboardIdxRef.current + 1) % list.length;
      const nextUrl = list[sampleClipboardIdxRef.current].url;
      setUrlInput(nextUrl);
      loadAndPlayUrl(nextUrl);
    };

    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard
        .readText()
        .then((txt) => {
          if (txt && txt.trim().length > 5) {
            const trimmed = txt.trim();
            setUrlInput(trimmed);
            loadAndPlayUrl(trimmed);
          } else {
            fallbackCycle();
          }
        })
        .catch(() => fallbackCycle());
    } else {
      fallbackCycle();
    }
  }, [loadAndPlayUrl, resetTopBarAutoHide]);

  const handleSelectTrack = useCallback(
    (idx: number) => {
      const tr = tracksRef.current[idx];
      if (!tr) return;
      const engine = audioRef.current!;
      engine.unlock();

      setCurrentTrackIdx(idx);
      currentTrackIdxRef.current = idx;
      bufferingRef.current = false;
      resetClockAnchor(0);
      setCurrentTime(0);
      setUrlInput(tr.url);
      applyPaletteByIdx(tr.autoPaletteIdx || 0);
      setSheetOpen(false);

      isPlayingRef.current = true;
      setIsPlaying(true);
      updateWakeLock(true);

      if (tr.isDemo || isDemoTrackUrl(tr.url)) {
        vocalAbortRef.current?.abort();
        engine.loadDemo();
        engine.setPlaying(true);
        triggerDemoVocalShimmer();
      } else {
        startRealYouTubeFlow(tr.url, tr.id, tr.autoPaletteIdx || 0);
      }
      resetTopBarAutoHide();
    },
    [
      applyPaletteByIdx,
      resetClockAnchor,
      resetTopBarAutoHide,
      startRealYouTubeFlow,
      triggerDemoVocalShimmer,
      updateWakeLock,
    ]
  );

  const handleFocusChange = useCallback(
    (focused: boolean) => {
      if (blurTimerRef.current) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
      if (focused) {
        setInputFocused(true);
        resetTopBarAutoHide();
      } else {
        blurTimerRef.current = window.setTimeout(() => {
          setInputFocused(false);
          resetTopBarAutoHide();
        }, 140);
      }
    },
    [resetTopBarAutoHide]
  );

  const handleClearInput = useCallback(() => {
    setUrlInput('');
    inputRef.current?.focus();
  }, []);

  const handleCustomColor = useCallback((which: 'obj' | 'bg', hex: string) => {
    setPalette((prev) => ({
      name: 'Custom',
      primary: which === 'obj' ? hex : prev.primary,
      secondary: prev.secondary,
      bg: which === 'bg' ? clampDarkStageHex(hex) : prev.bg,
    }));
  }, []);

  const handleStepStyle = useCallback((dir: number) => {
    setStyleId((prev) => {
      const idx = STYLES_CATALOG.findIndex((s) => s.id === prev);
      const nextIdx =
        (idx + dir + STYLES_CATALOG.length) % STYLES_CATALOG.length;
      return STYLES_CATALOG[nextIdx].id;
    });
  }, []);

  const handleResetCamera = useCallback(() => {
    cameraRef.current = { rotX: 0.32, rotY: 0.42, zoom: 1.0 };
    setCamMoved(false);
  }, []);

  const handleToggleFavByIdx = useCallback((idx: number) => {
    setTracks((prev) =>
      prev.map((t, i) => (i === idx ? { ...t, fav: !t.fav } : t))
    );
  }, []);

  const handleClearHistory = useCallback(() => {
    const currId = tracksRef.current[currentTrackIdxRef.current]?.id;
    setTracks((prev) => {
      const kept = prev.filter((t) => t.fav || t.id === currId);
      const newIdx = Math.max(
        0,
        kept.findIndex((t) => t.id === currId)
      );
      setCurrentTrackIdx(newIdx);
      currentTrackIdxRef.current = newIdx;
      return kept;
    });
  }, []);

  const handleToggleTabCapture = useCallback(async () => {
    const engine = audioRef.current!;
    if (isTabCapturing) {
      engine.stopTabCapture(true);
      setIsTabCapturing(false);
      return;
    }
    const ok = await engine.startTabCapture();
    if (ok) {
      setIsTabCapturing(true);
      bufferingRef.current = false;
      resetClockAnchor(0);
      setCurrentTime(0);
      isPlayingRef.current = true;
      setIsPlaying(true);
      setVocalReady(true);
      updateWakeLock(true);
      setSheetOpen(false);
      resetTopBarAutoHide();
    }
  }, [isTabCapturing, resetClockAnchor, resetTopBarAutoHide, updateWakeLock]);

  const handleDspPresetSelect = useCallback(
    (preset: Exclude<DspProfileId, 'custom'>) => {
      setDspConfig({ ...DSP_PRESETS[preset] });
    },
    []
  );

  const handleDspManualChange = useCallback((patch: Partial<DspConfig>) => {
    setDspConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  // --- CANVAS GESTURES: 24px Edge Dead-Zone + 3D Drag + 2-Finger Pinch-Zoom + 255ms Single/Double Tap ---
  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const localX = e.clientX - rect.left;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = [...activePointersRef.current.values()];
      pinchStartDistRef.current = Math.hypot(
        pts[0].x - pts[1].x,
        pts[0].y - pts[1].y
      );
      pinchStartZoomRef.current = cameraRef.current.zoom;
      isDraggingRef.current = false;
      return;
    }

    ptrDownTimeRef.current = performance.now();
    ptrMovedDistRef.current = 0;
    lastPtrXRef.current = e.clientX;
    lastPtrYRef.current = e.clientY;

    // 24px Left/Right Mobile Browser Back-Swipe Edge Dead-Zone
    if (localX < 24 || localX > rect.width - 24) {
      edgeBlockedRef.current = true;
      isDraggingRef.current = false;
      return;
    }
    edgeBlockedRef.current = false;
    isDraggingRef.current = true;
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // 2-Finger Pinch-to-Zoom
    if (
      activePointersRef.current.size === 2 &&
      pinchStartDistRef.current !== null
    ) {
      const pts = [...activePointersRef.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchStartDistRef.current > 10) {
        const ratio = dist / pinchStartDistRef.current;
        cameraRef.current.zoom = Math.max(
          0.6,
          Math.min(1.8, pinchStartZoomRef.current * ratio)
        );
        setCamMoved(true);
      }
      return;
    }

    if (!isDraggingRef.current || edgeBlockedRef.current) return;
    const dx = e.clientX - lastPtrXRef.current;
    const dy = e.clientY - lastPtrYRef.current;
    ptrMovedDistRef.current += Math.abs(dx) + Math.abs(dy);
    lastPtrXRef.current = e.clientX;
    lastPtrYRef.current = e.clientY;

    cameraRef.current.rotY += dx * 0.01;
    cameraRef.current.rotX = Math.max(
      -1.15,
      Math.min(1.15, cameraRef.current.rotX + dy * 0.01)
    );
    if (ptrMovedDistRef.current > 8) {
      setCamMoved(true);
    }
  };

  const onCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }
    isDraggingRef.current = false;

    const tapDur = performance.now() - ptrDownTimeRef.current;
    if (tapDur < 260 && ptrMovedDistRef.current < 10 && !edgeBlockedRef.current) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const side =
        localX < rect.width * 0.42
          ? 'left'
          : localX > rect.width * 0.58
            ? 'right'
            : 'center';
      const nowMs = performance.now();
      const isRapidSameSide =
        side !== 'center' &&
        side === lastTapSideRef.current &&
        (nowMs - lastTapTimeRef.current < 280 || skipAccumRef.current !== 0);

      if (isRapidSameSide) {
        if (singleTapTimerRef.current) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        accumulatingSkip(side === 'left' ? -5 : 5);
        lastTapTimeRef.current = nowMs;
      } else {
        lastTapTimeRef.current = nowMs;
        lastTapSideRef.current = side;
        if (singleTapTimerRef.current) {
          window.clearTimeout(singleTapTimerRef.current);
        }
        singleTapTimerRef.current = window.setTimeout(() => {
          singleTapTimerRef.current = null;
          toggleTopBarVisibility();
        }, 255);
      }
    }
  };

  const onCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    cameraRef.current.zoom = Math.max(
      0.6,
      Math.min(1.8, cameraRef.current.zoom - e.deltaY * 0.001)
    );
    setCamMoved(true);
  };

  // Current track, style, and synced lyrics computation
  const currentTrack = tracks[currentTrackIdx] ?? tracks[0];
  const activeStyle =
    STYLES_CATALOG.find((s) => s.id === styleId) ?? STYLES_CATALOG[0];
  const is3D = activeStyle.tag === '3D';

  let lyricCurr = '';
  let lyricNext = '';
  if (currentTrack?.hasLyrics && currentTrack.lyrics.length > 0) {
    const isDemo = currentTrack.isDemo || isDemoTrackUrl(currentTrack.url);
    const tSec = isDemo ? currentTime % 48 : currentTime;
    let idx = -1;
    for (let i = 0; i < currentTrack.lyrics.length; i++) {
      if (
        tSec >= currentTrack.lyrics[i].start &&
        tSec < currentTrack.lyrics[i].end
      ) {
        idx = i;
        break;
      }
    }
    if (idx === -1) {
      // Before the first lyric timestamp (instrumental intro)
      if (tSec < currentTrack.lyrics[0].start) {
        lyricCurr = '♪  ♪  ♪';
        const firstTxt = currentTrack.lyrics[0].text;
        lyricNext = firstTxt === '♪  ♪  ♪' ? '' : firstTxt;
      } else {
        // After the last lyric timestamp (instrumental outro)
        lyricCurr = '♪  ♪  ♪';
        lyricNext = '';
      }
    } else {
      lyricCurr = currentTrack.lyrics[idx]?.text ?? '';
      const nextCandidate =
        idx < currentTrack.lyrics.length - 1
          ? currentTrack.lyrics[idx + 1].text
          : isDemo
            ? currentTrack.lyrics[0].text
            : '';
      lyricNext = nextCandidate === '♪  ♪  ♪' ? '' : nextCandidate;
    }
  }

  return (
    <div
      id="appStage"
      className="relative w-[100dvw] h-[100dvh] overflow-clip select-none"
      style={
        {
          background: palette.bg,
          '--viz-primary': palette.primary,
          '--viz-secondary': palette.secondary,
        } as React.CSSProperties
      }
    >
      {/* LAYER 0: FULLSCREEN VISUALIZER CANVAS */}
      <canvas
        ref={canvasRef}
        id="vizCanvas"
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerUp}
        onPointerCancel={onCanvasPointerUp}
        onWheel={onCanvasWheel}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* YOUTUBE-STYLE DOUBLE TAP SKIP RIPPLE INDICATORS */}
      {skipBadge && (
        <div
          key={skipBadge.key}
          className={`pointer-events-none absolute ${
            skipBadge.side === 'left' ? 'left-6' : 'right-6'
          } top-1/3 z-20 px-3.5 py-2 rounded-2xl bg-black/65 backdrop-blur-md border border-white/20 text-white text-xs font-bold skip-feedback`}
        >
          {skipBadge.label}
        </div>
      )}

      {/* RESTORE BUTTON WHEN FULL CLEAN SCREEN IS ACTIVE */}
      <button
        type="button"
        id="btnRestoreUI"
        onClick={() => {
          setCleanMode(false);
          resetTopBarAutoHide();
        }}
        className={`${
          cleanMode ? '' : 'hidden'
        } absolute top-4 right-4 z-30 w-11 h-11 rounded-full flex items-center justify-center text-white bg-black/60 hover:bg-black/80 border border-white/20 backdrop-blur-md shadow-lg transition`}
        title="Tampilkan Kontrol"
      >
        <svg
          className="w-4 h-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
        </svg>
      </button>

      {/* LAYER 1: NON-OVERLAPPING 3-ZONE FLEX COLUMN */}
      <div
        id="uiShell"
        className="relative z-10 w-full h-full flex flex-col justify-between p-3.5 pointer-events-none transition-opacity duration-300"
        style={{
          opacity: cleanMode ? 0 : 1,
          pointerEvents: cleanMode ? 'none' : undefined,
        }}
      >
        <TopPasteBar
          urlInput={urlInput}
          onUrlChange={setUrlInput}
          inputFocused={inputFocused}
          topBarHidden={topBarHidden || cleanMode}
          inputRef={inputRef}
          onFocusChange={handleFocusChange}
          onClearInput={handleClearInput}
          onOneTapPaste={handleOneTapPaste}
          onSubmitUrl={() => loadAndPlayUrl(urlInput)}
          onEnterCleanMode={() => setCleanMode(true)}
        />

        <LyricsOverlay
          inputFocused={inputFocused}
          showReset3D={is3D && camMoved && !cleanMode}
          onResetCamera={handleResetCamera}
          hasLyrics={Boolean(currentTrack?.hasLyrics)}
          lyricsOn={lyricsOn}
          lyricCurr={lyricCurr}
          lyricNext={lyricNext}
        />

        {currentTrack && (
          <PlayerDock
            track={currentTrack}
            palette={palette}
            activeStyle={activeStyle}
            isPlaying={isPlaying}
            currentTime={currentTime}
            repeat={repeat}
            lyricsOn={lyricsOn}
            reactMode={reactMode}
            vocalReady={vocalReady}
            inputFocused={inputFocused || cleanMode}
            scrubbing={scrubbing}
            onToggleFav={() => handleToggleFavByIdx(currentTrackIdx)}
            onSetReactMode={setReactMode}
            onScrubVisibility={setScrubbing}
            onSeekInput={(val) => {
              resetClockAnchor(val);
              setCurrentTime(val);
              audioRef.current?.seek(val);
            }}
            onToggleRepeat={() => setRepeat((r) => !r)}
            onSkip={accumulatingSkip}
            onTogglePlay={togglePlay}
            onToggleLyrics={() => {
              if (!currentTrack.hasLyrics) return;
              setLyricsOn((l) => !l);
            }}
            onStepStyle={handleStepStyle}
            onOpenSheet={() => {
              setSheetTab('styles');
              setSheetOpen(true);
            }}
            onCyclePalette={() => applyPaletteByIdx(paletteIdx + 1)}
          />
        )}
      </div>

      {/* LAYER 2: STUDIO BOTTOM SHEET */}
      <StudioBottomSheet
        open={sheetOpen}
        activeTab={sheetTab}
        styleId={styleId}
        palette={palette}
        sensitivity={sensitivity}
        dspConfig={dspConfig}
        speed={speed}
        bassGain={bassGain}
        vocalEqGain={vocalEqGain}
        tracks={tracks}
        currentTrackIdx={currentTrackIdx}
        libFilter={libFilter}
        backendUrl={backendUrl}
        canTabCapture={canTabCapture}
        isTabCapturing={isTabCapturing}
        onClose={() => setSheetOpen(false)}
        onSwitchTab={setSheetTab}
        onSelectStyle={setStyleId}
        onSelectPalette={applyPaletteByIdx}
        onCustomColor={handleCustomColor}
        onSensitivityChange={setSensitivity}
        onDspPresetSelect={handleDspPresetSelect}
        onDspManualChange={handleDspManualChange}
        onSpeedChange={setSpeed}
        onBassChange={setBassGain}
        onVocalEqChange={setVocalEqGain}
        onLibFilterChange={setLibFilter}
        onClearHistory={handleClearHistory}
        onSelectTrack={handleSelectTrack}
        onToggleTrackFav={handleToggleFavByIdx}
        onSaveBackendUrl={(url) => setBackendUrl(saveBackendUrl(url))}
        onToggleTabCapture={handleToggleTabCapture}
      />
    </div>
  );
}
