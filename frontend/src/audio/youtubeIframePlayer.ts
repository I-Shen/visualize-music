declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement,
        options: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (ev: { target: YTPlayerInstance }) => void;
            onStateChange?: (ev: { data: number; target: YTPlayerInstance }) => void;
            onError?: (ev: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  unMute: () => void;
  setVolume: (vol: number) => void;
  destroy: () => void;
}

let apiLoadPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT && window.YT.Player) {
    return Promise.resolve();
  }
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise<void>((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  });

  return apiLoadPromise;
}

export class YouTubeIframeBridge {
  private container: HTMLDivElement | null = null;
  private player: YTPlayerInstance | null = null;
  private ready = false;
  private pendingVideoId: string | null = null;
  private pendingPlay = false;
  private pendingRate = 1.0;
  private cancelled = false;

  public onDuration?: (duration: number) => void;
  public onEnded?: () => void;
  public onPlayingChange?: (playing: boolean) => void;
  public onBufferingChange?: (buffering: boolean) => void;
  public onTimeSync?: (timeSec: number) => void;

  private ensureContainer(): HTMLDivElement {
    if (this.container) return this.container;
    const host = document.createElement('div');
    host.id = 'yt-audio-host';
    host.style.position = 'fixed';
    host.style.bottom = '0';
    host.style.right = '0';
    host.style.width = '1px';
    host.style.height = '1px';
    host.style.opacity = '0.001';
    host.style.pointerEvents = 'none';
    host.style.overflow = 'hidden';
    host.style.zIndex = '-1';

    const inner = document.createElement('div');
    host.appendChild(inner);
    document.body.appendChild(host);
    this.container = host;
    return inner;
  }

  public async load(videoId: string, autoplay: boolean): Promise<void> {
    this.cancelled = false;
    this.pendingVideoId = videoId;
    this.pendingPlay = autoplay;

    if (this.player && this.ready) {
      if (autoplay) {
        this.player.loadVideoById(videoId, 0);
        this.player.unMute();
        this.player.setVolume(100);
        this.player.setPlaybackRate(this.pendingRate);
      } else {
        this.player.cueVideoById(videoId, 0);
      }
      return;
    }

    await loadYouTubeIframeApi();
    if (this.cancelled || this.player) return;

    const targetEl = this.ensureContainer();
    const YT = window.YT;
    if (!YT || !YT.Player) return;

    this.player = new YT.Player(targetEl, {
      width: 200,
      height: 200,
      videoId,
      playerVars: {
        autoplay: autoplay ? 1 : 0,
        controls: 0,
        disablekb: 1,
        fs: 0,
        iv_load_policy: 3,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
        origin: window.location.origin,
      },
      events: {
        onReady: (ev) => {
          this.ready = true;
          if (this.cancelled) {
            try {
              ev.target.stopVideo();
            } catch {
              // ignore
            }
            return;
          }
          ev.target.unMute();
          ev.target.setVolume(100);
          ev.target.setPlaybackRate(this.pendingRate);
          if (this.pendingVideoId && this.pendingVideoId !== videoId) {
            if (this.pendingPlay) {
              ev.target.loadVideoById(this.pendingVideoId, 0);
            } else {
              ev.target.cueVideoById(this.pendingVideoId, 0);
            }
          } else if (this.pendingPlay) {
            ev.target.playVideo();
          }
          const dur = ev.target.getDuration();
          if (Number.isFinite(dur) && dur > 0) {
            this.onDuration?.(dur);
          }
        },
        onStateChange: (ev) => {
          const dur = ev.target.getDuration();
          if (Number.isFinite(dur) && dur > 0) {
            this.onDuration?.(dur);
          }
          const t = ev.target.getCurrentTime();
          if (Number.isFinite(t)) {
            this.onTimeSync?.(t);
          }
          // 0 = ENDED, 1 = PLAYING, 2 = PAUSED, 3 = BUFFERING
          if (ev.data === 0) {
            this.onBufferingChange?.(false);
            this.onEnded?.();
          } else if (ev.data === 1) {
            this.onBufferingChange?.(false);
            this.onPlayingChange?.(true);
          } else if (ev.data === 2) {
            this.onBufferingChange?.(false);
            this.onPlayingChange?.(false);
          } else if (ev.data === 3) {
            this.onBufferingChange?.(true);
          }
        },
      },
    });
  }

  public play(): void {
    this.pendingPlay = true;
    if (this.player && this.ready) {
      this.player.unMute();
      this.player.playVideo();
    }
  }

  public pause(): void {
    this.pendingPlay = false;
    if (this.player && this.ready) {
      this.player.pauseVideo();
    }
  }

  public stop(): void {
    this.cancelled = true;
    this.pendingPlay = false;
    this.pendingVideoId = null;
    if (this.player && this.ready) {
      try {
        this.player.stopVideo();
      } catch {
        // ignore
      }
    }
  }

  public seekTo(sec: number): void {
    if (this.player && this.ready) {
      try {
        this.player.seekTo(Math.max(0, sec), true);
      } catch {
        // ignore
      }
    }
  }

  public setPlaybackRate(rate: number): void {
    this.pendingRate = rate;
    if (this.player && this.ready) {
      try {
        this.player.setPlaybackRate(rate);
      } catch {
        // ignore
      }
    }
  }

  public getCurrentTime(): number | null {
    if (this.player && this.ready) {
      try {
        const t = this.player.getCurrentTime();
        return Number.isFinite(t) ? t : null;
      } catch {
        return null;
      }
    }
    return null;
  }

  public dispose(): void {
    if (this.player) {
      try {
        this.player.destroy();
      } catch {
        // ignore
      }
      this.player = null;
      this.ready = false;
    }
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }
}
