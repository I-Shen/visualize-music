import { DEFAULT_DSP_CONFIG } from '../constants';
import type { DspConfig, ReactMode, TrackItem, VocalCurveData } from '../types';
import { YouTubeIframeBridge } from './youtubeIframePlayer';

const MELODY_SCALE = [1.0, 1.125, 1.25, 1.5, 1.667, 1.5, 1.25, 1.125];

export interface AudioFrameOutput {
  beatEnergy: number;
  vocalEnergy: number;
  activeEnergy: number;
  beatFlux: number;       // 0..1.5 Spectral Flux Onset punch
  centroid: number;       // 0..1 Spectral Centroid (warm -> bright)
  stereoBalance: number;  // -1 (left) .. +1 (right)
  freqBins: Float32Array;
}

function hzToMel(hz: number): number {
  return 2595 * Math.log10(1 + hz / 700);
}

function melToHz(mel: number): number {
  return 700 * (Math.pow(10, mel / 2595) - 1);
}

export class MusicAudioEngine {
  private audioCtx: AudioContext | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private vocalFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private dspBus: GainNode | null = null;

  // Dual-Analyser + Stereo Split (Left/Right) ala vizz.fm
  private displayAnalyser: AnalyserNode | null = null;
  private onsetAnalyser: AnalyserNode | null = null;
  private leftAnalyser: AnalyserNode | null = null;
  private rightAnalyser: AnalyserNode | null = null;

  private displayFft: Uint8Array<ArrayBuffer> | null = null;
  private onsetFft: Uint8Array<ArrayBuffer> | null = null;
  private prevOnsetFft: Uint8Array<ArrayBuffer> | null = null;
  private leftFft: Uint8Array<ArrayBuffer> | null = null;
  private rightFft: Uint8Array<ArrayBuffer> | null = null;

  private mediaEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;

  // Desktop Tab Audio Capture (getDisplayMedia)
  private tabStream: MediaStream | null = null;
  private tabSource: MediaStreamAudioSourceNode | null = null;

  private ytBridge = new YouTubeIframeBridge();
  private fallbackVideoId: string | null = null;

  private mode: 'demo' | 'stream' | 'youtube' | 'tabCapture' = 'demo';
  private isPlaying = false;
  private speed = 1.0;
  private bassGain = 4;
  private vocalEqGain = 2;
  private dsp: DspConfig = { ...DEFAULT_DSP_CONFIG };

  private nextStepTime = 0;
  private stepIndex = 0;

  // Smoothed DSP envelopes
  private beatEnergy = 0;
  private vocalEnergy = 0;
  private beatFlux = 0;
  private centroid = 0.5;
  private stereoBalance = 0;
  private agcPeak = 0.55;
  private effectiveMaxBin = 512;

  public readonly freqBins = new Float32Array(48);
  private readonly peakBins = new Float32Array(48);

  private vocalCurve: VocalCurveData | null = null;

  public onStreamError?: () => void;
  public onStreamEnded?: () => void;
  public onStreamDuration?: (duration: number) => void;
  public onExternalPlayingChange?: (playing: boolean) => void;
  public onTabCaptureEnded?: () => void;
  public onTimeSync?: (timeSec: number) => void;
  public onBufferingChange?: (buffering: boolean) => void;

  private buffering = false;

  constructor() {
    this.ytBridge.onDuration = (dur) => {
      if (this.mode === 'youtube') {
        this.onStreamDuration?.(dur);
      }
    };
    this.ytBridge.onEnded = () => {
      if (this.mode === 'youtube') {
        this.buffering = false;
        this.onBufferingChange?.(false);
        this.onStreamEnded?.();
      }
    };
    this.ytBridge.onPlayingChange = (playing) => {
      if (this.mode === 'youtube') {
        this.isPlaying = playing;
        this.onExternalPlayingChange?.(playing);
      }
    };
    this.ytBridge.onBufferingChange = (isBuf) => {
      if (this.mode === 'youtube') {
        this.buffering = isBuf;
        this.onBufferingChange?.(isBuf);
      }
    };
    this.ytBridge.onTimeSync = (t) => {
      if (this.mode === 'youtube') {
        this.onTimeSync?.(t);
      }
    };
  }

  public isMediaBuffering(): boolean {
    return this.buffering;
  }

  public setDspConfig(cfg: DspConfig): void {
    this.dsp = { ...cfg };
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

      this.dspBus = this.audioCtx.createGain();
      this.dspBus.gain.value = 1.0;

      // 1. High-resolution Display Analyser (2048 -> 1024 bins)
      this.displayAnalyser = this.audioCtx.createAnalyser();
      this.displayAnalyser.fftSize = 2048;
      this.displayAnalyser.smoothingTimeConstant = 0.62;
      this.displayAnalyser.minDecibels = -88;
      this.displayAnalyser.maxDecibels = -12;
      this.displayFft = new Uint8Array(
        new ArrayBuffer(this.displayAnalyser.frequencyBinCount)
      );

      // 2. Fast Onset Analyser (1024 -> 512 bins, low smoothing for crisp Spectral Flux)
      this.onsetAnalyser = this.audioCtx.createAnalyser();
      this.onsetAnalyser.fftSize = 1024;
      this.onsetAnalyser.smoothingTimeConstant = 0.18;
      this.onsetFft = new Uint8Array(
        new ArrayBuffer(this.onsetAnalyser.frequencyBinCount)
      );
      this.prevOnsetFft = new Uint8Array(
        new ArrayBuffer(this.onsetAnalyser.frequencyBinCount)
      );

      // 3. Stereo Split (Left & Right Analysers)
      const splitter = this.audioCtx.createChannelSplitter(2);
      this.leftAnalyser = this.audioCtx.createAnalyser();
      this.leftAnalyser.fftSize = 512;
      this.leftAnalyser.smoothingTimeConstant = 0.55;
      this.leftFft = new Uint8Array(
        new ArrayBuffer(this.leftAnalyser.frequencyBinCount)
      );

      this.rightAnalyser = this.audioCtx.createAnalyser();
      this.rightAnalyser.fftSize = 512;
      this.rightAnalyser.smoothingTimeConstant = 0.55;
      this.rightFft = new Uint8Array(
        new ArrayBuffer(this.rightAnalyser.frequencyBinCount)
      );

      // Wire playback path: filters -> speakers AND filters -> dspBus
      this.bassFilter.connect(this.vocalFilter);
      this.vocalFilter.connect(this.audioCtx.destination);
      this.vocalFilter.connect(this.dspBus);
      this.masterGain.connect(this.bassFilter);

      // Wire DSP analysis bus (isolated from destination so tab capture never echoes!)
      this.dspBus.connect(this.displayAnalyser);
      this.dspBus.connect(this.onsetAnalyser);
      this.dspBus.connect(splitter);
      splitter.connect(this.leftAnalyser, 0);
      splitter.connect(this.rightAnalyser, 1);
    }

    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  public static supportsTabCapture(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia)
    );
  }

  public async startTabCapture(): Promise<boolean> {
    if (!MusicAudioEngine.supportsTabCapture()) return false;
    this.unlock();
    if (!this.audioCtx || !this.dspBus) return false;

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        } as MediaTrackConstraints,
        video: { frameRate: 1 },
      });

      // Keep audio track only; stop video track to save CPU/GPU
      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      stream.getVideoTracks().forEach((t) => t.stop());

      // Stop other playback sources
      this.stopTabCapture(false);
      this.ytBridge.stop();
      if (this.mediaEl) {
        this.mediaEl.pause();
      }

      this.tabStream = stream;
      this.tabSource = this.audioCtx.createMediaStreamSource(stream);
      // Connect ONLY to dspBus (never to destination to prevent double audio echo)
      this.tabSource.connect(this.dspBus);

      this.mode = 'tabCapture';
      this.isPlaying = true;
      this.vocalCurve = null;

      audioTracks[0].addEventListener('ended', () => {
        this.stopTabCapture(true);
      });

      return true;
    } catch {
      return false;
    }
  }

  public stopTabCapture(notify = false): void {
    if (this.tabSource) {
      try {
        this.tabSource.disconnect();
      } catch {
        // ignore
      }
      this.tabSource = null;
    }
    if (this.tabStream) {
      this.tabStream.getTracks().forEach((t) => t.stop());
      this.tabStream = null;
    }
    if (this.mode === 'tabCapture') {
      this.mode = 'demo';
      this.isPlaying = false;
      if (notify) this.onTabCaptureEnded?.();
    }
  }

  private ensureMediaElement(): HTMLAudioElement {
    if (!this.mediaEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.addEventListener('error', () => {
        if (this.mode === 'stream') {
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
      el.addEventListener('timeupdate', () => {
        if (this.mode === 'stream' && Number.isFinite(el.currentTime)) {
          this.onTimeSync?.(el.currentTime);
        }
      });
      el.addEventListener('seeking', () => {
        if (this.mode === 'stream') {
          this.buffering = true;
          this.onBufferingChange?.(true);
        }
      });
      el.addEventListener('seeked', () => {
        if (this.mode === 'stream') {
          this.buffering = false;
          this.onBufferingChange?.(false);
          if (Number.isFinite(el.currentTime)) {
            this.onTimeSync?.(el.currentTime);
          }
        }
      });
      el.addEventListener('waiting', () => {
        if (this.mode === 'stream') {
          this.buffering = true;
          this.onBufferingChange?.(true);
        }
      });
      el.addEventListener('stalled', () => {
        if (this.mode === 'stream') {
          this.buffering = true;
          this.onBufferingChange?.(true);
        }
      });
      el.addEventListener('playing', () => {
        if (this.mode === 'stream') {
          this.buffering = false;
          this.onBufferingChange?.(false);
          if (Number.isFinite(el.currentTime)) {
            this.onTimeSync?.(el.currentTime);
          }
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
    this.stopTabCapture(false);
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
    this.stopTabCapture(false);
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
    this.stopTabCapture(false);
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
      el.play().catch(() => {});
    }
  }

  public setVocalCurve(data: VocalCurveData | null): void {
    this.vocalCurve = data;
  }

  public getMode(): 'demo' | 'stream' | 'youtube' | 'tabCapture' {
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
        // ignore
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

  private envelopeStep(
    current: number,
    target: number,
    dt: number,
    attackMs: number,
    releaseMs: number
  ): number {
    const tau = Math.max(0.003, (target > current ? attackMs : releaseMs) / 1000);
    const alpha = 1 - Math.exp(-dt / tau);
    return current + (target - current) * alpha;
  }

  public sampleFrame(
    secNow: number,
    dt: number,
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
    const hasRealAnalyser =
      (this.mode === 'stream' || this.mode === 'tabCapture') &&
      this.isPlaying &&
      this.displayAnalyser &&
      this.onsetAnalyser &&
      this.displayFft &&
      this.onsetFft &&
      this.prevOnsetFft;

    if (hasRealAnalyser) {
      const disp = this.displayFft!;
      const onset = this.onsetFft!;
      const prevOnset = this.prevOnsetFft!;

      this.displayAnalyser!.getByteFrequencyData(disp);
      this.onsetAnalyser!.getByteFrequencyData(onset);

      const sampleRate = this.audioCtx?.sampleRate || 48000;
      const nyquist = sampleRate * 0.5;
      const totalBins = disp.length; // 1024

      // 1. Adaptive Spectrum Cap (effectiveRange ala vizz.fm)
      let activeMax = Math.floor(totalBins * 0.32);
      for (let i = totalBins - 1; i >= activeMax; i--) {
        if (disp[i] > 8) {
          activeMax = i + 1;
          break;
        }
      }
      const targetMaxBin = Math.floor(
        totalBins * (1 - this.dsp.spectrumCompress) +
          activeMax * this.dsp.spectrumCompress
      );
      this.effectiveMaxBin += (Math.max(96, targetMaxBin) - this.effectiveMaxBin) * 0.08;
      const maxFreqHz = (this.effectiveMaxBin / totalBins) * nyquist;
      const minFreqHz = 28;

      // 2. Spectral Flux Onset Detection (positive-only frame delta on bass/kick band)
      const fluxEnd = Math.min(onset.length, Math.floor(onset.length * 0.28));
      let posFluxSum = 0;
      for (let i = 1; i < fluxEnd; i++) {
        const diff = onset[i] - prevOnset[i];
        if (diff > 0) posFluxSum += diff;
      }
      prevOnset.set(onset);
      const rawFlux = Math.min(
        1.5,
        (posFluxSum / Math.max(1, fluxEnd) / 255) * 11.5 * this.dsp.fluxWeight
      );
      this.beatFlux = this.envelopeStep(
        this.beatFlux,
        rawFlux,
        dt,
        Math.max(4, this.dsp.attackMs * 0.6),
        Math.max(55, this.dsp.releaseMs * 0.75)
      );

      // 3. Spectral Centroid (brightness 0..1)
      let weightedSum = 0;
      let magSum = 0;
      const centroidCap = Math.min(totalBins, Math.floor(this.effectiveMaxBin));
      for (let i = 1; i < centroidCap; i++) {
        const v = disp[i];
        weightedSum += i * v;
        magSum += v;
      }
      const rawCentroid =
        magSum > 12 ? Math.min(1, weightedSum / magSum / Math.max(1, centroidCap)) : 0.35;
      this.centroid += (rawCentroid - this.centroid) * 0.14;

      // 4. Stereo Split Left/Right Balance (-1..+1) & Center Vocal Ratio
      let rawStereo = 0;
      let centerVocalEstimate = 0;
      if (this.leftAnalyser && this.rightAnalyser && this.leftFft && this.rightFft) {
        this.leftAnalyser.getByteFrequencyData(this.leftFft);
        this.rightAnalyser.getByteFrequencyData(this.rightFft);
        let lSum = 0;
        let rSum = 0;
        let midVocalSum = 0;
        let sideVocalSum = 0;
        const n = this.leftFft.length;
        for (let i = 2; i < n; i++) {
          const lv = this.leftFft[i];
          const rv = this.rightFft[i];
          lSum += lv;
          rSum += rv;
          // Vocal formant range (~300Hz - 3400Hz)
          const hz = (i / n) * nyquist;
          if (hz >= 300 && hz <= 3400) {
            midVocalSum += (lv + rv) * 0.5;
            sideVocalSum += Math.abs(lv - rv);
          }
        }
        const tot = lSum + rSum;
        if (tot > 16) {
          rawStereo = Math.max(-1, Math.min(1, ((rSum - lSum) / tot) * 3.2));
        }
        const vocalBandNorm = midVocalSum / (Math.max(1, n * 0.16) * 255);
        const centerFactor =
          midVocalSum > 10 ? Math.max(0, 1 - (sideVocalSum / midVocalSum) * 1.35) : 0;
        centerVocalEstimate = Math.min(1, vocalBandNorm * (0.45 + 0.9 * centerFactor));
      }
      this.stereoBalance += (rawStereo - this.stereoBalance) * 0.18;

      // 5. Base Beat Energy + Auto-Gain Control (AGC)
      let bassSum = 0;
      const bassBins = Math.max(4, Math.floor((220 / nyquist) * totalBins));
      for (let i = 1; i <= bassBins && i < totalBins; i++) bassSum += disp[i];
      const rawBass = bassSum / (bassBins * 255);
      const combinedBeat = Math.min(1.25, rawBass * 0.72 + this.beatFlux * 0.55);

      // Adaptive AGC peak follower so quiet acoustic & loud EDM both look great
      this.agcPeak = Math.max(
        0.28,
        Math.max(combinedBeat, this.agcPeak * Math.exp(-dt / 4.5))
      );
      const agcScale = Math.min(1.65, 0.78 / this.agcPeak);

      // 6. Vocal Energy (Neural AI / STFT curve > Center-Channel fallback)
      let rawVocal = 0;
      if (this.vocalCurve && this.vocalCurve.curve.length > 0) {
        const idx = Math.min(
          this.vocalCurve.curve.length - 1,
          Math.max(0, Math.floor(currentTime * this.vocalCurve.fps))
        );
        rawVocal = this.vocalCurve.curve[idx];
        if (
          track.hasLyrics &&
          track.lyrics.length > 0 &&
          !this.isVocalSection(track, currentTime, false)
        ) {
          rawVocal *= 0.12;
        }
        if (rawVocal < 0.07) rawVocal = 0;
      } else {
        rawVocal = centerVocalEstimate > 0.14 ? centerVocalEstimate : 0;
        if (
          this.mode === 'stream' &&
          track.hasLyrics &&
          track.lyrics.length > 0 &&
          !this.isVocalSection(track, currentTime, false)
        ) {
          rawVocal = 0;
        }
      }

      this.beatEnergy = this.envelopeStep(
        this.beatEnergy,
        Math.min(1.25, combinedBeat * agcScale),
        dt,
        this.dsp.attackMs,
        this.dsp.releaseMs
      );
      this.vocalEnergy = this.envelopeStep(
        this.vocalEnergy,
        rawVocal,
        dt,
        Math.max(8, this.dsp.attackMs),
        rawVocal === 0 ? 75 : this.dsp.releaseMs
      );
      if (this.vocalEnergy < 0.015) this.vocalEnergy = 0;

      const activeEnergy =
        (useVocal ? this.vocalEnergy : this.beatEnergy) * sensitivity;

      // 7. Map 1024 FFT bins -> 48 visual bands using Log / Mel / Linear + Bass Tilt + Peak Hold/Decay
      const logMin = Math.log(minFreqHz);
      const logMax = Math.log(Math.max(minFreqHz + 50, maxFreqHz));
      const melMin = hzToMel(minFreqHz);
      const melMax = hzToMel(Math.max(minFreqHz + 50, maxFreqHz));

      for (let i = 0; i < 48; i++) {
        const t0 = i / 48;
        const t1 = (i + 1) / 48;

        let f0: number;
        let f1: number;
        if (this.dsp.scale === 'log') {
          f0 = Math.exp(logMin + (logMax - logMin) * t0);
          f1 = Math.exp(logMin + (logMax - logMin) * t1);
        } else if (this.dsp.scale === 'mel') {
          f0 = melToHz(melMin + (melMax - melMin) * t0);
          f1 = melToHz(melMin + (melMax - melMin) * t1);
        } else {
          f0 = minFreqHz + (maxFreqHz - minFreqHz) * t0;
          f1 = minFreqHz + (maxFreqHz - minFreqHz) * t1;
        }

        const b0 = Math.max(1, Math.min(totalBins - 1, Math.floor((f0 / nyquist) * totalBins)));
        const b1 = Math.max(b0, Math.min(totalBins - 1, Math.ceil((f1 / nyquist) * totalBins)));

        let peakMag = 0;
        for (let b = b0; b <= b1; b++) {
          if (disp[b] > peakMag) peakMag = disp[b];
        }
        let val = peakMag / 255;

        // Bass Attenuation Tilt (vizz.fm technique so sub-bass doesn't drown mids/highs)
        const tilt = 1 - this.dsp.bassTilt * (1 - t0);
        val = Math.min(1.3, val * tilt * agcScale);

        let target: number;
        if (useVocal) {
          if (this.vocalEnergy <= 0.02) {
            target = 0;
          } else {
            const bell = Math.exp(-Math.pow((t0 - 0.48) * 2.8, 2));
            target =
              (this.vocalEnergy * 0.75 * bell + val * this.vocalEnergy * 0.65) *
              sensitivity;
          }
        } else {
          target = (val * 0.92 + this.beatFlux * 0.14 * (1 - t0 * 0.6)) * sensitivity;
        }

        // Peak Hold + Exponential Decay blended with Asymmetric Attack/Release
        const clipped = Math.min(1.35, target);
        if (clipped >= this.peakBins[i]) {
          this.peakBins[i] = clipped;
        } else {
          this.peakBins[i] *= Math.pow(this.dsp.peakDecay, dt * 60);
        }
        const shaped = target === 0 ? 0 : Math.max(clipped, this.peakBins[i] * 0.85);
        this.freqBins[i] = this.envelopeStep(
          this.freqBins[i],
          shaped,
          dt,
          this.dsp.attackMs,
          target === 0 ? 70 : this.dsp.releaseMs
        );
      }

      return {
        beatEnergy: this.beatEnergy,
        vocalEnergy: this.vocalEnergy,
        activeEnergy,
        beatFlux: this.beatFlux,
        centroid: this.centroid,
        stereoBalance: this.stereoBalance,
        freqBins: this.freqBins,
      };
    }

    // Fallback / Demo / YouTube IFrame / Paused Idle
    const isDemoMode = this.mode === 'demo';
    const beatPeriod = 60 / (track.bpm || 120);
    const beatPhase = (currentTime % beatPeriod) / beatPeriod;
    const rawBeat = this.isPlaying
      ? Math.pow(Math.max(0, 1 - beatPhase * 2.05), 2.0) * 0.88 +
        0.14 +
        0.08 * Math.sin(currentTime * 3.7)
      : 0.08 + 0.03 * Math.sin(secNow * 2);

    const rawFlux = this.isPlaying
      ? Math.pow(Math.max(0, 1 - beatPhase * 5.0), 2.5) * 0.95 * this.dsp.fluxWeight
      : 0;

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

    this.beatEnergy = this.envelopeStep(
      this.beatEnergy,
      rawBeat,
      dt,
      this.dsp.attackMs,
      this.dsp.releaseMs
    );
    this.beatFlux = this.envelopeStep(
      this.beatFlux,
      rawFlux,
      dt,
      Math.max(5, this.dsp.attackMs * 0.6),
      Math.max(60, this.dsp.releaseMs * 0.7)
    );
    this.vocalEnergy = this.envelopeStep(
      this.vocalEnergy,
      rawVocal,
      dt,
      this.dsp.attackMs,
      rawVocal === 0 ? 75 : this.dsp.releaseMs
    );
    if (this.vocalEnergy < 0.015) this.vocalEnergy = 0;

    this.centroid = 0.45 + 0.25 * Math.sin(secNow * 0.7 + this.beatEnergy);
    this.stereoBalance = this.isPlaying ? Math.sin(currentTime * 1.1) * 0.35 : 0;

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
            const bell = Math.exp(-Math.pow((norm - 0.48) * 3.1, 2));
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
      this.freqBins[i] = this.envelopeStep(
        this.freqBins[i],
        Math.min(1.3, target),
        dt,
        this.dsp.attackMs,
        target === 0 ? 70 : this.dsp.releaseMs
      );
    }

    return {
      beatEnergy: this.beatEnergy,
      vocalEnergy: this.vocalEnergy,
      activeEnergy,
      beatFlux: this.beatFlux,
      centroid: this.centroid,
      stereoBalance: this.stereoBalance,
      freqBins: this.freqBins,
    };
  }

  public dispose(): void {
    this.stopTabCapture(false);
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
