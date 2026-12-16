import type { ReactMode, TrackItem, VocalCurveData } from '../types';
import { YouTubeIframeBridge } from './youtubeIframePlayer';

const MELODY_SCALE = [1.0, 1.125, 1.25, 1.5, 1.667, 1.5, 1.25, 1.125];

export interface AudioFrameOutput {
  beatEnergy: number;
  vocalEnergy: number;
  activeEnergy: number;
  freqBins: Float32Array;
}

export class MusicAudioEngine {
  private audioCtx: AudioContext | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private vocalFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private fftData: Uint8Array<ArrayBuffer> | null = null;

  private ytBridge = new YouTubeIframeBridge();
  private fallbackVideoId: string | null = null;

  private mode: 'demo' | 'stream' | 'youtube' = 'demo';
  private isPlaying = false;
  private speed = 1.0;
  private bassGain = 4;
  private vocalEqGain = 2;

  private nextStepTime = 0;
  private stepIndex = 0;

  private beatEnergy = 0;
  private vocalEnergy = 0;
  public readonly freqBins = new Float32Array(48);

  private vocalCurve: VocalCurveData | null = null;

  public onStreamError?: () => void;
  public onStreamEnded?: () => void;
  public onStreamDuration?: (duration: number) => void;
  public onExternalPlayingChange?: (playing: boolean) => void;

  constructor() {
    this.ytBridge.onDuration = (dur) => {
      if (this.mode === 'youtube') {
        this.onStreamDuration?.(dur);
      }
    };
    this.ytBridge.onEnded = () => {
      if (this.mode === 'youtube') {
        this.onStreamEnded?.();
      }
    };
    this.ytBridge.onPlayingChange = (playing) => {
      if (this.mode === 'youtube') {
        this.isPlaying = playing;
        this.onExternalPlayingChange?.(playing);
      }
    };
  }

  public unlock(): void {
    if (!this.audioCtx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return;
      this.audioCtx = new AC();

      const nav = navigator as Navigator & {
        audioSession?: { type: string };
      };
      if (nav.audioSession) {
        try {
          nav.audioSession.type = 'playback';
        } catch {
          // ignore on unsupported browsers
        }
      }

      this.bassFilter = this.audioCtx.createBiquadFilter();
      this.bassFilter.type = 'lowshelf';
      this.bassFilter.frequency.value = 180;
      this.bassFilter.gain.value = this.bassGain;

      this.vocalFilter = this.audioCtx.createBiquadFilter();
      this.vocalFilter.type = 'peaking';
      this.vocalFilter.frequency.value = 1400;
      this.vocalFilter.Q.value = 1.0;
      this.vocalFilter.gain.value = this.vocalEqGain;

      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.value = 0.28;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;
      this.fftData = new Uint8Array(
        new ArrayBuffer(this.analyser.frequencyBinCount)
      );

      this.bassFilter.connect(this.vocalFilter);
      this.vocalFilter.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.masterGain.connect(this.bassFilter);
    }

    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  private ensureMediaElement(): HTMLAudioElement {
    if (!this.mediaEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.addEventListener('error', () => {
        if (this.mode === 'stream') {
          // NEVER silently fall back to fake synth beats for real YouTube links!
          if (this.fallbackVideoId) {
            const vid = this.fallbackVideoId;
            this.fallbackVideoId = null;
            this.loadYouTube(vid);
          } else {
            this.onStreamError?.();
          }
        }
      });
      el.addEventListener('ended', () => {
        if (this.mode === 'stream') {
          this.onStreamEnded?.();
        }
      });
      el.addEventListener('loadedmetadata', () => {
        if (
          this.mode === 'stream' &&
          Number.isFinite(el.duration) &&
          el.duration > 0
        ) {
          this.onStreamDuration?.(el.duration);
        }
      });
      this.mediaEl = el;
    }

    if (this.audioCtx && !this.mediaSource && this.bassFilter) {
      try {
        this.mediaSource = this.audioCtx.createMediaElementSource(this.mediaEl);
        this.mediaSource.connect(this.bassFilter);
      } catch {
        // ignore if already connected
      }
    }
    return this.mediaEl;
  }

  public loadDemo(): void {
    this.mode = 'demo';
    this.fallbackVideoId = null;
    this.vocalCurve = null;
    this.ytBridge.stop();
    if (this.mediaEl) {
      this.mediaEl.pause();
      this.mediaEl.removeAttribute('src');
      this.mediaEl.load();
    }
  }

  public loadYouTube(videoId: string): void {
    this.mode = 'youtube';
    this.fallbackVideoId = null;
    this.vocalCurve = null;
    if (this.mediaEl) {
      this.mediaEl.pause();
      this.mediaEl.removeAttribute('src');
      this.mediaEl.load();
    }
    this.ytBridge.setPlaybackRate(this.speed);
    this.ytBridge.load(videoId, this.isPlaying).catch(() => {});
  }

  public loadStream(streamUrl: string, fallbackVideoId?: string | null): void {
    this.unlock();
    this.ytBridge.stop();
    this.mode = 'stream';
    this.fallbackVideoId = fallbackVideoId ?? null;
    this.vocalCurve = null;
    const el = this.ensureMediaElement();
    el.pause();
    el.src = streamUrl;
    el.playbackRate = this.speed;
    el.load();
    if (this.isPlaying) {
      el.play().catch(() => {
        // If blocked or fails, error event handles YouTube fallback
      });
    }
  }

  public setVocalCurve(data: VocalCurveData | null): void {
    this.vocalCurve = data;
  }

  public getMode(): 'demo' | 'stream' | 'youtube' {
    return this.mode;
  }

  public setPlaying(playing: boolean): void {
    this.isPlaying = playing;
    if (playing) {
      this.unlock();
      if (this.audioCtx) {
        this.nextStepTime = this.audioCtx.currentTime + 0.02;
      }
      if (this.mode === 'stream' && this.mediaEl) {
        this.mediaEl.play().catch(() => {});
      } else if (this.mode === 'youtube') {
        this.ytBridge.play();
      }
    } else {
      if (this.mode === 'stream' && this.mediaEl) {
        this.mediaEl.pause();
      } else if (this.mode === 'youtube') {
        this.ytBridge.pause();
      }
    }
  }

  public seek(sec: number): void {
    if (this.mode === 'stream' && this.mediaEl) {
      try {
        this.mediaEl.currentTime = Math.max(0, sec);
      } catch {
        // ignore if metadata not yet loaded
      }
    } else if (this.mode === 'youtube') {
      this.ytBridge.seekTo(sec);
    }
  }

  public getStreamTime(): number | null {
    if (this.mode === 'stream' && this.mediaEl) {
      return this.mediaEl.currentTime;
    }
    if (this.mode === 'youtube') {
      return this.ytBridge.getCurrentTime();
    }
    return null;
  }

  public setSpeed(spd: number): void {
    this.speed = spd;
    if (this.mediaEl) {
      this.mediaEl.playbackRate = spd;
    }
    this.ytBridge.setPlaybackRate(spd);
  }

  public setBassGain(db: number): void {
    this.bassGain = db;
    if (this.bassFilter) {
      this.bassFilter.gain.value = db;
    }
  }

  public setVocalEqGain(db: number): void {
    this.vocalEqGain = db;
    if (this.vocalFilter) {
      this.vocalFilter.gain.value = db;
    }
  }

  private isVocalSection(track: TrackItem, sec: number, loop48: boolean): boolean {
    if (!track.hasLyrics || track.lyrics.length === 0) return false;
    const t = loop48 ? sec % 48 : sec;
    for (let i = 0; i < track.lyrics.length; i++) {
      const seg = track.lyrics[i];
      if (t >= seg.start && t < seg.end) return seg.vocal;
    }
    return false;
  }

  private triggerKick(time: number): void {
    if (!this.audioCtx || !this.masterGain) return;
    const osc = this.audioCtx.createOscillator();
    const g = this.audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135 * this.speed, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.14);
    g.gain.setValueAtTime(0.85, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.19);
  }

  private triggerHat(time: number): void {
    if (!this.audioCtx || !this.masterGain) return;
    const osc = this.audioCtx.createOscillator();
    const g = this.audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(3400, time);
    g.gain.setValueAtTime(0.07, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.045);
  }

  private triggerVocalNote(time: number, freq: number, dur: number): void {
    if (!this.audioCtx || !this.masterGain) return;
    const osc = this.audioCtx.createOscillator();
    const sub = this.audioCtx.createOscillator();
    const formant = this.audioCtx.createBiquadFilter();
    const g = this.audioCtx.createGain();

    osc.type = 'sawtooth';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(freq * this.speed, time);
    sub.frequency.setValueAtTime(freq * 2 * this.speed, time);

    const vib = this.audioCtx.createOscillator();
    const vibGain = this.audioCtx.createGain();
    vib.frequency.value = 5.4;
    vibGain.gain.value = 4.2;
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(980, time);
    formant.Q.value = 2.4;

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.32, time + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(formant);
    sub.connect(formant);
    formant.connect(g);
    g.connect(this.masterGain);

    vib.start(time);
    osc.start(time);
    sub.start(time);
    vib.stop(time + dur + 0.02);
    osc.stop(time + dur + 0.02);
    sub.stop(time + dur + 0.02);
  }

  private scheduleDemoSteps(track: TrackItem, currentTime: number): void {
    // STRICT GUARD: Never emit synthetic beats unless explicitly in demo track mode
    if (!this.isPlaying || !this.audioCtx || this.mode !== 'demo') return;
    const stepDur = 60 / (track.bpm * this.speed) / 2;
    while (this.nextStepTime < this.audioCtx.currentTime + 0.12) {
      if (this.stepIndex % 2 === 0) this.triggerKick(this.nextStepTime);
      else this.triggerHat(this.nextStepTime);

      if (
        this.isVocalSection(track, currentTime, true) &&
        this.stepIndex % 8 !== 7
      ) {
        const ratio = MELODY_SCALE[this.stepIndex % MELODY_SCALE.length];
        this.triggerVocalNote(
          this.nextStepTime,
          track.baseNote * ratio,
          stepDur * 0.85
        );
      }
      this.nextStepTime += stepDur;
      this.stepIndex++;
    }
  }

  public sampleFrame(
    secNow: number,
    currentTime: number,
    track: TrackItem,
    reactMode: ReactMode,
    vocalReady: boolean,
    sensitivity: number
  ): AudioFrameOutput {
    if (this.mode === 'demo') {
      this.scheduleDemoSteps(track, currentTime);
    }

    const useVocal = reactMode === 'vocal' && vocalReady;

    if (
      this.mode === 'stream' &&
      this.isPlaying &&
      this.analyser &&
      this.fftData
    ) {
      this.analyser.getByteFrequencyData(this.fftData);

      let bassSum = 0;
      for (let i = 0; i < 10; i++) bassSum += this.fftData[i];
      const rawBeat = Math.min(1.0, bassSum / (10 * 210));

      let rawVocal = 0;
      if (this.vocalCurve && this.vocalCurve.curve.length > 0) {
        const idx = Math.min(
          this.vocalCurve.curve.length - 1,
          Math.max(0, Math.floor(currentTime * this.vocalCurve.fps))
        );
        rawVocal = this.vocalCurve.curve[idx];
        // Cross-check with synced lyrics when available: suppress instrumental gaps
        if (
          track.hasLyrics &&
          track.lyrics.length > 0 &&
          !this.isVocalSection(track, currentTime, false)
        ) {
          rawVocal *= 0.15;
        }
        // Hard gate so instrumental sections stay completely still
        if (rawVocal < 0.08) rawVocal = 0;
      } else {
        let midSum = 0;
        for (let i = 10; i < 36; i++) midSum += this.fftData[i];
        rawVocal = Math.min(1.0, midSum / (26 * 220));
        if (
          track.hasLyrics &&
          track.lyrics.length > 0 &&
          !this.isVocalSection(track, currentTime, false)
        ) {
          rawVocal = 0;
        }
      }

      this.beatEnergy += (rawBeat - this.beatEnergy) * 0.28;
      this.vocalEnergy += (rawVocal - this.vocalEnergy) * (rawVocal === 0 ? 0.45 : 0.28);
      if (this.vocalEnergy < 0.015) this.vocalEnergy = 0;

      const activeEnergy =
        (useVocal ? this.vocalEnergy : this.beatEnergy) * sensitivity;

      for (let i = 0; i < 48; i++) {
        const binIdx = Math.min(this.fftData.length - 1, Math.floor(i * 1.45));
        const normFft = this.fftData[binIdx] / 255;
        let target: number;
        if (useVocal) {
          if (this.vocalEnergy <= 0.02) {
            target = 0;
          } else {
            const norm = i / 48;
            const bell = Math.exp(-Math.pow((norm - 0.45) * 3.1, 2));
            target =
              (this.vocalEnergy * 0.85 * bell +
                normFft * this.vocalEnergy * 0.55) *
              sensitivity;
          }
        } else {
          target = normFft * sensitivity * 1.05;
        }
        this.freqBins[i] +=
          (Math.min(1.3, target) - this.freqBins[i]) * (target === 0 ? 0.45 : 0.32);
      }

      return {
        beatEnergy: this.beatEnergy,
        vocalEnergy: this.vocalEnergy,
        activeEnergy,
        freqBins: this.freqBins,
      };
    }

    // YouTube IFrame mode (real YouTube audio plays from iframe; drive visuals smoothly)
    // or Demo / Paused idle animation
    const isDemoMode = this.mode === 'demo';
    const beatPeriod = 60 / (track.bpm || 120);
    const beatPhase = (currentTime % beatPeriod) / beatPeriod;
    const rawBeat = this.isPlaying
      ? Math.pow(Math.max(0, 1 - beatPhase * 2.05), 2.0) * 0.88 +
        0.14 +
        0.08 * Math.sin(currentTime * 3.7)
      : 0.08 + 0.03 * Math.sin(secNow * 2);

    let rawVocal = 0.05 + 0.02 * Math.sin(secNow * 2.4);
    if (this.isPlaying) {
      if (this.vocalCurve && this.vocalCurve.curve.length > 0) {
        const idx = Math.min(
          this.vocalCurve.curve.length - 1,
          Math.max(0, Math.floor(currentTime * this.vocalCurve.fps))
        );
        rawVocal = this.vocalCurve.curve[idx];
      } else {
        const vocalActive = track.hasLyrics
          ? this.isVocalSection(track, currentTime, isDemoMode)
          : !isDemoMode;
        if (vocalActive) {
          rawVocal =
            0.36 +
            0.35 * Math.sin(currentTime * 6.5) +
            0.22 * Math.cos(currentTime * 11.2);
          rawVocal = Math.max(0.08, Math.min(1.0, rawVocal));
        } else {
          rawVocal = 0;
        }
      }
    }

    this.beatEnergy += (rawBeat - this.beatEnergy) * 0.26;
    this.vocalEnergy += (rawVocal - this.vocalEnergy) * (rawVocal === 0 ? 0.45 : 0.22);
    if (this.vocalEnergy < 0.015) this.vocalEnergy = 0;

    const activeEnergy =
      (useVocal ? this.vocalEnergy : this.beatEnergy) * sensitivity;

    for (let i = 0; i < 48; i++) {
      const norm = i / 48;
      let target = 0.06 + 0.03 * Math.sin(secNow * 2.5 + i * 0.35);
      if (this.isPlaying) {
        if (useVocal) {
          if (this.vocalEnergy <= 0.02) {
            target = 0;
          } else {
            const bell = Math.exp(-Math.pow((norm - 0.45) * 3.3, 2));
            const ripple = 0.65 + 0.35 * Math.sin(currentTime * 9 + i * 0.45);
            target = this.vocalEnergy * bell * ripple * sensitivity;
          }
        } else {
          const bassWeight = Math.pow(1 - norm * 0.72, 1.45);
          const wave =
            0.55 + 0.45 * Math.abs(Math.sin(currentTime * 7 + i * 0.5));
          target =
            (this.beatEnergy * bassWeight * 0.85 +
              this.vocalEnergy * 0.35 * wave) *
            sensitivity;
        }
      }
      this.freqBins[i] += (Math.min(1.3, target) - this.freqBins[i]) * 0.28;
    }

    return {
      beatEnergy: this.beatEnergy,
      vocalEnergy: this.vocalEnergy,
      activeEnergy,
      freqBins: this.freqBins,
    };
  }

  public dispose(): void {
    this.ytBridge.dispose();
    if (this.mediaEl) {
      this.mediaEl.pause();
      this.mediaEl.removeAttribute('src');
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
    }
  }
}
