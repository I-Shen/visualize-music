import type { Palette, StyleId } from '../types';

interface BokehDot {
  x: number;
  y: number;
  r: number;
  spd: number;
  phase: number;
}

interface GalaxyPoint {
  r: number;
  a: number;
  y: number;
  size: number;
}

export interface CameraState {
  rotX: number;
  rotY: number;
  zoom: number;
}

export interface RenderParams {
  styleId: StyleId;
  palette: Palette;
  activeEnergy: number;
  beatFlux: number;
  centroid: number;
  stereoBalance: number;
  freqBins: Float32Array;
  isPlaying: boolean;
  currentTime: number;
  secNow: number;
  dt: number;
  camera: CameraState;
}

interface ProjectedPoint {
  sx: number;
  sy: number;
  scale: number;
}

function parseHexRgb(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  if (c.length !== 6) return [34, 211, 238];
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return [34, 211, 238];
  }
  return [r, g, b];
}

function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  const toH = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

export class VisualizerEngine {
  private bokehList: BokehDot[] = [];
  private galaxyPts: GalaxyPoint[] = [];

  // Adaptive FPS Guard (PRD Pengaman #3)
  private lowPower = false;
  private lowFpsSeconds = 0;
  private highFpsSeconds = 0;

  // Scrolling EKG / Heartbeat continuous waveform recorder (Left -> Right)
  private readonly ekgHistory = new Float32Array(210);
  private ekgSampleAccum = 0;
  private ekgPhase = 0;
  private ekgQrsTimer = 0;
  private ekgQrsAmp = 0;

  constructor() {
    for (let b = 0; b < 26; b++) {
      this.bokehList.push({
        x: Math.random(),
        y: Math.random() * 0.72,
        r: 1.5 + Math.random() * 3.5,
        spd: 0.012 + Math.random() * 0.025,
        phase: Math.random() * Math.PI * 2,
      });
    }

    for (let g = 0; g < 240; g++) {
      const arm = g % 3;
      const rad = 16 + (g / 240) * 160;
      const ang = g * 0.15 + arm * ((Math.PI * 2) / 3);
      this.galaxyPts.push({
        r: rad,
        a: ang,
        y: (Math.random() - 0.5) * 40,
        size: 1.3 + Math.random() * 2.3,
      });
    }
  }

  private updateFpsGuard(dt: number): void {
    if (dt <= 0) return;
    const fps = 1 / dt;
    if (fps < 35) {
      this.lowFpsSeconds += dt;
      this.highFpsSeconds = 0;
      if (this.lowFpsSeconds >= 2.0) {
        this.lowPower = true;
      }
    } else if (fps >= 50) {
      this.highFpsSeconds += dt;
      this.lowFpsSeconds = 0;
      if (this.highFpsSeconds >= 3.0) {
        this.lowPower = false;
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    cw: number,
    ch: number,
    params: RenderParams
  ): void {
    this.updateFpsGuard(params.dt);

    const isLandscape = cw > 520;
    const fy = isLandscape ? ch * 0.36 : ch * 0.34;
    const {
      palette,
      activeEnergy,
      beatFlux,
      centroid,
      stereoBalance,
      secNow,
      styleId,
      isPlaying,
      currentTime,
    } = params;

    // Centroid-driven dynamic tint blending between primary & secondary
    const dynPrimary = lerpHexColor(palette.primary, palette.secondary, centroid * 0.38);
    const dynSecondary = lerpHexColor(palette.secondary, palette.primary, centroid * 0.28);

    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, cw, ch);

    // Stereo-reactive background aura with beatFlux bloom
    const auraX = cw * (0.48 + stereoBalance * 0.11);
    const auraRadius = Math.max(cw, ch) * (0.62 + beatFlux * 0.14);
    const aura1 = ctx.createRadialGradient(auraX, fy, 8, auraX, fy, auraRadius);
    aura1.addColorStop(0, dynPrimary + '3c');
    aura1.addColorStop(0.55, dynSecondary + '1a');
    aura1.addColorStop(1, 'transparent');
    ctx.fillStyle = aura1;
    ctx.fillRect(0, 0, cw, ch);

    // Ambient Bokeh
    const bokehCount = this.lowPower ? 12 : this.bokehList.length;
    for (let k = 0; k < bokehCount; k++) {
      const bk = this.bokehList[k];
      const by = (((bk.y - secNow * bk.spd) % 0.72) + 0.72) % 0.72;
      const bx =
        bk.x +
        Math.sin(secNow * 0.8 + bk.phase) * 0.03 +
        stereoBalance * 0.025;
      ctx.beginPath();
      ctx.arc(
        bx * cw,
        by * ch,
        bk.r * (0.8 + activeEnergy * 0.32 + beatFlux * 0.22),
        0,
        Math.PI * 2
      );
      ctx.fillStyle = k % 2 === 0 ? dynPrimary + '44' : dynSecondary + '44';
      ctx.fill();
    }

    if (styleId === 'bars2d') {
      this.drawBars2D(ctx, cw, ch, fy, isLandscape, dynPrimary, dynSecondary, params);
    } else if (styleId === 'ring2d') {
      this.drawRing2D(ctx, cw, ch, fy, isLandscape, dynPrimary, dynSecondary, params);
    } else if (styleId === 'wave2d') {
      this.drawWave2D(ctx, cw, fy, dynPrimary, dynSecondary, params);
    } else if (styleId === 'pulse2d') {
      this.drawPulseEKG2D(ctx, cw, ch, fy, isLandscape, dynPrimary, dynSecondary, params);
    } else if (styleId === 'sphere3d') {
      this.drawSphere3D(ctx, cw, fy, isLandscape, dynPrimary, dynSecondary, params);
    } else if (styleId === 'terrain3d') {
      this.drawTerrain3D(
        ctx,
        cw,
        fy,
        isLandscape,
        isPlaying ? currentTime : secNow * 0.35,
        dynPrimary,
        dynSecondary,
        params
      );
    } else if (styleId === 'galaxy3d') {
      this.drawGalaxy3D(ctx, cw, fy, isLandscape, dynPrimary, dynSecondary, params);
    } else if (styleId === 'tunnel3d') {
      this.drawTunnel3D(
        ctx,
        cw,
        fy,
        isLandscape,
        isPlaying ? currentTime : secNow * 0.4,
        dynPrimary,
        dynSecondary,
        params
      );
    }
  }

  private project3D(
    x: number,
    y: number,
    z: number,
    cw: number,
    fy: number,
    isLandscape: boolean,
    camera: CameraState,
    stereoOffset = 0
  ): ProjectedPoint | null {
    const rotY = camera.rotY + stereoOffset * 0.18;
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    const x1 = x * cosY - z * sinY;
    const z1 = z * cosY + x * sinY;

    const cosX = Math.cos(camera.rotX);
    const sinX = Math.sin(camera.rotX);
    const y2 = y * cosX - z1 * sinX;
    const z2 = z1 * cosX + y * sinX;

    const baseFov = isLandscape ? 245 : 300;
    const fov = baseFov * camera.zoom;
    const dist = 420 + z2;
    if (dist < 30) return null;
    const scale = fov / dist;
    return {
      sx: cw * 0.5 + x1 * scale,
      sy: fy + y2 * scale,
      scale,
    };
  }

  private drawRoundedBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    ctx.fill();
  }

  private drawBars2D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    ch: number,
    cy: number,
    isLandscape: boolean,
    dynPrimary: string,
    dynSecondary: string,
    params: RenderParams
  ): void {
    const { freqBins, beatFlux, stereoBalance } = params;
    const count = 28;
    const totalW = Math.min(cw * 0.86, 460);
    const startX = (cw - totalW) * 0.5 + stereoBalance * 8;
    const stepW = totalW / count;
    const barW = stepW * 0.64;
    const maxH = isLandscape ? ch * 0.24 : ch * 0.2;

    const barGrad = ctx.createLinearGradient(0, cy - maxH, 0, cy);
    barGrad.addColorStop(0, dynSecondary);
    barGrad.addColorStop(1, dynPrimary);

    const glow = this.lowPower ? 0 : 14 + Math.min(10, beatFlux * 10);
    ctx.shadowBlur = glow;
    ctx.shadowColor = dynPrimary;

    // 1-sided linear spectrum (Left = Bass -> Mid = Vocal -> Right = Treble)
    for (let i = 0; i < count; i++) {
      const binIdx = Math.min(47, Math.floor((i / (count - 1)) * 47));
      const val = freqBins[binIdx];
      const h = Math.max(4, val * maxH);
      const x = startX + i * stepW;

      ctx.fillStyle = barGrad;
      this.drawRoundedBar(ctx, x, cy - h, barW, h, 99);

      ctx.shadowBlur = 0;
      ctx.fillStyle = dynPrimary + '40';
      this.drawRoundedBar(ctx, x, cy + 5, barW, Math.max(3, h * 0.45), 99);
      ctx.shadowBlur = glow;
    }

    ctx.fillStyle = beatFlux > 0.45 ? '#ffffffdd' : '#ffffffaa';
    ctx.fillRect(startX, cy + 1, totalW, 1.5 + Math.min(1.5, beatFlux));
    ctx.shadowBlur = 0;
  }

  private drawRing2D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    ch: number,
    cy: number,
    isLandscape: boolean,
    dynPrimary: string,
    dynSecondary: string,
    params: RenderParams
  ): void {
    const { activeEnergy, beatFlux, stereoBalance, freqBins, secNow } = params;
    const cx = cw * 0.5 + stereoBalance * 14;
    const baseR =
      Math.min(cw, ch) * (isLandscape ? 0.15 : 0.16) +
      activeEnergy * 9 +
      beatFlux * 8;

    // Outer Onset Shockwave Ring driven by beatFlux
    ctx.beginPath();
    ctx.arc(cx, cy, baseR + 22 + activeEnergy * 20 + beatFlux * 26, 0, Math.PI * 2);
    ctx.strokeStyle = dynSecondary + (beatFlux > 0.35 ? '66' : '33');
    ctx.lineWidth = 1.5 + beatFlux * 1.4;
    ctx.stroke();

    const innerGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, baseR * 0.85);
    innerGrad.addColorStop(0, dynSecondary + '88');
    innerGrad.addColorStop(1, dynPrimary + '22');
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = innerGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = dynPrimary;
    ctx.stroke();

    const spokes = 48;
    ctx.shadowBlur = this.lowPower ? 0 : 14;
    ctx.shadowColor = dynPrimary;
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.4;
    for (let i = 0; i < spokes; i++) {
      const ang = (i / spokes) * Math.PI * 2 + secNow * 0.25 + stereoBalance * 0.2;
      const amp = freqBins[i] * (isLandscape ? 46 : 62);
      const r1 = baseR + 4;
      const r2 = r1 + 5 + amp;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      ctx.strokeStyle = i % 2 === 0 ? dynPrimary : dynSecondary;
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.shadowBlur = 0;
  }

  private drawWave2D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    cy: number,
    dynPrimary: string,
    dynSecondary: string,
    params: RenderParams
  ): void {
    const { activeEnergy, beatFlux, stereoBalance, isPlaying, currentTime, secNow } =
      params;
    const t = isPlaying ? currentTime : secNow * 0.4;
    const punch = Math.max(0.18, activeEnergy + beatFlux * 0.35);
    const layers = [
      { color: dynPrimary, amp: 76, freq: 0.017, speed: 4.8, width: 3.5 },
      { color: dynSecondary, amp: 58, freq: 0.023, speed: -3.6, width: 2.5 },
      { color: '#ffffffcc', amp: 36, freq: 0.031, speed: 6.2, width: 1.6 },
    ];
    ctx.shadowBlur = this.lowPower ? 0 : 16;
    ctx.shadowColor = dynPrimary;
    for (let l = 0; l < layers.length; l++) {
      const lay = layers[l];
      ctx.beginPath();
      for (let x = 0; x <= cw; x += 6) {
        const normX = x / cw;
        const env = Math.sin(normX * Math.PI);
        const tiltY = (normX - 0.5) * stereoBalance * 28;
        const y =
          cy +
          tiltY +
          Math.sin(x * lay.freq + t * lay.speed + stereoBalance * 1.4) *
            lay.amp *
            punch *
            env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = lay.color;
      ctx.lineWidth = lay.width;
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }

  /**
   * 2D Pulse EKG (Continuous Left-to-Right Scrolling Waveform Recorder)
   * Records audio energy & beatFlux onset spikes continuously while playing,
   * drawing a smooth curved bipolar heartbeat trace flowing left -> right.
   */
  private drawPulseEKG2D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    ch: number,
    cy: number,
    isLandscape: boolean,
    dynPrimary: string,
    dynSecondary: string,
    params: RenderParams
  ): void {
    const { activeEnergy, beatFlux, centroid, stereoBalance, isPlaying, dt } =
      params;

    const len = this.ekgHistory.length;
    const stepInterval = 1 / 55; // Fixed 55 samples/sec for consistent scroll speed

    if (isPlaying) {
      this.ekgSampleAccum += dt;
      while (this.ekgSampleAccum >= stepInterval) {
        this.ekgSampleAccum -= stepInterval;

        // Shift recorded history from LEFT (index 0) -> RIGHT (index len - 1)
        for (let i = len - 1; i > 0; i--) {
          this.ekgHistory[i] = this.ekgHistory[i - 1];
        }

        // Trigger sharp bipolar QRS heartbeat complex on strong beatFlux onset
        if (beatFlux > 0.34 && this.ekgQrsTimer <= 0 && activeEnergy > 0.04) {
          this.ekgQrsTimer = 1.0;
          this.ekgQrsAmp = Math.min(1.25, 0.55 + beatFlux * 0.65 + activeEnergy * 0.35);
        }

        let sample = 0;
        if (activeEnergy <= 0.025) {
          // Clean flatline during silent / instrumental-only vocal gaps
          sample = 0;
          this.ekgQrsTimer = Math.max(0, this.ekgQrsTimer - 0.16);
        } else {
          // Harmonic organic oscillation driven by activeEnergy + spectral centroid
          this.ekgPhase += 0.34 + centroid * 0.28 + activeEnergy * 0.15;
          const harmonicRipple =
            Math.sin(this.ekgPhase) * 0.36 +
            Math.sin(this.ekgPhase * 2.15 + stereoBalance) * 0.16;

          let qrsPulse = 0;
          if (this.ekgQrsTimer > 0) {
            const p = 1 - this.ekgQrsTimer; // 0..1 across spike duration
            // Classic curved EKG spike: small dip -> tall peak -> deep trough -> recovery wave
            if (p < 0.18) {
              qrsPulse = -Math.sin((p / 0.18) * Math.PI) * 0.28;
            } else if (p < 0.48) {
              qrsPulse = Math.sin(((p - 0.18) / 0.30) * Math.PI) * 1.15;
            } else if (p < 0.74) {
              qrsPulse = -Math.sin(((p - 0.48) / 0.26) * Math.PI) * 0.82;
            } else {
              qrsPulse = Math.sin(((p - 0.74) / 0.26) * Math.PI) * 0.32;
            }
            qrsPulse *= this.ekgQrsAmp;
            this.ekgQrsTimer = Math.max(0, this.ekgQrsTimer - 0.085);
          }

          sample = Math.max(
            -1.25,
            Math.min(1.25, harmonicRipple * Math.min(1.1, activeEnergy * 0.95) + qrsPulse)
          );
        }

        this.ekgHistory[0] = sample;
      }
    }

    const padX = Math.max(14, cw * 0.04);
    const drawW = cw - padX * 2;
    const maxAmp = (isLandscape ? ch * 0.21 : ch * 0.17);

    // Subtle baseline guide
    ctx.beginPath();
    ctx.moveTo(padX, cy);
    ctx.lineTo(padX + drawW, cy);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Build smooth curved path using quadratic midpoint interpolation
    const buildCurvePath = () => {
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const x = padX + (i / (len - 1)) * drawW;
        // Gentle taper at far right tail so waves exit smoothly
        const tailFade = i > len - 18 ? (len - 1 - i) / 18 : 1;
        const y = cy - this.ekgHistory[i] * maxAmp * tailFade;

        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          const prevX = padX + ((i - 1) / (len - 1)) * drawW;
          const prevFade = i - 1 > len - 18 ? (len - 1 - (i - 1)) / 18 : 1;
          const prevY = cy - this.ekgHistory[i - 1] * maxAmp * prevFade;
          const midX = (prevX + x) * 0.5;
          const midY = (prevY + y) * 0.5;
          ctx.quadraticCurveTo(prevX, prevY, midX, midY);
        }
      }
    };

    const lineGrad = ctx.createLinearGradient(padX, cy, padX + drawW, cy);
    lineGrad.addColorStop(0, dynPrimary);
    lineGrad.addColorStop(0.55, dynSecondary);
    lineGrad.addColorStop(1, dynPrimary + '55');

    // Outer neon glow curve
    buildCurvePath();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 3.2;
    ctx.shadowBlur = this.lowPower ? 0 : 16 + beatFlux * 8;
    ctx.shadowColor = dynPrimary;
    ctx.stroke();

    // Crisp bright inner core
    buildCurvePath();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffffcc';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Glowing live emitter head on the left edge where new audio is recorded
    const headY = cy - this.ekgHistory[0] * maxAmp;
    ctx.beginPath();
    ctx.arc(padX, headY, 4.2 + beatFlux * 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.shadowBlur = this.lowPower ? 0 : 14;
    ctx.shadowColor = dynPrimary;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  private drawSphere3D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    fy: number,
    isLandscape: boolean,
    dynPrimary: string,
    dynSecondary: string,
    params: RenderParams
  ): void {
    const { activeEnergy, beatFlux, stereoBalance, secNow: t, camera } = params;
    const latSteps = this.lowPower ? 9 : 12;
    const lonSteps = this.lowPower ? 16 : 22;
    const baseR = 104 + beatFlux * 14;
    ctx.lineWidth = 1.35;

    for (let i = 1; i < latSteps; i++) {
      const theta = (i / latSteps) * Math.PI;
      ctx.beginPath();
      let started = false;
      for (let j = 0; j <= lonSteps; j++) {
        const phi = (j / lonSteps) * Math.PI * 2;
        const deform =
          1 +
          (activeEnergy * 0.32 + beatFlux * 0.16) *
            Math.sin(theta * 4 + t * 4.2) *
            Math.cos(phi * 3 - t * 3.2);
        const r = baseR * deform;
        const p = this.project3D(
          r * Math.sin(theta) * Math.cos(phi),
          r * Math.cos(theta),
          r * Math.sin(theta) * Math.sin(phi),
          cw,
          fy,
          isLandscape,
          camera,
          stereoBalance
        );
        if (p) {
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
          if (j % 4 === 0 && i % 2 === 0) {
            ctx.fillStyle = '#ffffffcc';
            ctx.fillRect(p.sx - 1.2, p.sy - 1.2, 2.4, 2.4);
          }
        }
      }
      ctx.strokeStyle = i % 2 === 0 ? dynPrimary : dynSecondary;
      ctx.stroke();
    }
  }

  private drawTerrain3D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    fy: number,
    isLandscape: boolean,
    t: number,
    dynPrimary: string,
    dynSecondary: string,
    params: RenderParams
  ): void {
    const { activeEnergy, beatFlux, stereoBalance, freqBins, camera } = params;
    const sunR = 44 + activeEnergy * 9 + beatFlux * 10;
    const sunGrad = ctx.createLinearGradient(0, fy - 80, 0, fy + 10);
    sunGrad.addColorStop(0, dynSecondary);
    sunGrad.addColorStop(1, dynPrimary);
    ctx.beginPath();
    ctx.arc(cw * 0.5 + stereoBalance * 10, fy - 28, sunR, 0, Math.PI * 2);
    ctx.fillStyle = sunGrad;
    ctx.shadowBlur = this.lowPower ? 0 : 22 + beatFlux * 12;
    ctx.shadowColor = dynSecondary;
    ctx.fill();
    ctx.shadowBlur = 0;

    const cols = 15;
    const rows = this.lowPower ? 10 : 13;
    const spacing = 25;
    const scroll = (t * 2.5) % 1;

    ctx.lineWidth = 1.4;
    for (let rz = 0; rz < rows; rz++) {
      ctx.beginPath();
      let started = false;
      for (let cxIdx = 0; cxIdx < cols; cxIdx++) {
        const gx = (cxIdx - (cols - 1) * 0.5) * spacing;
        const gz = (rz - scroll - rows * 0.42) * spacing;
        const valley = Math.abs(cxIdx - (cols - 1) * 0.5) / (cols * 0.5);
        const binVal = freqBins[(cxIdx * 3) % 48];
        const gy = 62 - valley * binVal * 88 * (0.42 + activeEnergy * 0.65);
        const p = this.project3D(
          gx,
          gy,
          gz,
          cw,
          fy,
          isLandscape,
          camera,
          stereoBalance * 0.6
        );
        if (p) {
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        }
      }
      ctx.strokeStyle = rz % 2 === 0 ? dynPrimary : dynSecondary;
      ctx.stroke();
    }
  }

  private drawGalaxy3D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    fy: number,
    isLandscape: boolean,
    dynPrimary: string,
    dynSecondary: string,
    params: RenderParams
  ): void {
    const { activeEnergy, beatFlux, stereoBalance, secNow: t, camera } = params;
    const core = this.project3D(
      0,
      0,
      0,
      cw,
      fy,
      isLandscape,
      camera,
      stereoBalance
    );
    if (core) {
      const flareR = 38 + activeEnergy * 20 + beatFlux * 24;
      const cg = ctx.createRadialGradient(core.sx, core.sy, 2, core.sx, core.sy, flareR);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.4, dynPrimary + '88');
      cg.addColorStop(1, 'transparent');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(core.sx, core.sy, flareR + 4, 0, Math.PI * 2);
      ctx.fill();
    }

    const step = this.lowPower ? 2 : 1;
    for (let i = 0; i < this.galaxyPts.length; i += step) {
      const gp = this.galaxyPts[i];
      const spin = gp.a + t * 0.55 + activeEnergy * 0.25 + beatFlux * 0.18;
      const pulseR = gp.r * (0.85 + activeEnergy * 0.34 + beatFlux * 0.14);
      const p = this.project3D(
        Math.cos(spin) * pulseR,
        gp.y * (0.7 + activeEnergy * 0.75) +
          Math.sin(spin * 2 + t * 3) * 9 * activeEnergy,
        Math.sin(spin) * pulseR,
        cw,
        fy,
        isLandscape,
        camera,
        stereoBalance
      );
      if (p) {
        const rad = Math.max(
          1.1,
          gp.size * p.scale * (1 + activeEnergy * 0.5 + beatFlux * 0.25)
        );
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
        ctx.fillStyle = i % 3 === 0 ? dynSecondary : dynPrimary;
        ctx.fill();
      }
    }
  }

  private drawTunnel3D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    fy: number,
    isLandscape: boolean,
    t: number,
    dynPrimary: string,
    dynSecondary: string,
    params: RenderParams
  ): void {
    const { activeEnergy, beatFlux, stereoBalance, camera } = params;
    const rings = this.lowPower ? 8 : 11;
    const sides = 8;
    const flow = (t * (1.8 + beatFlux * 0.45)) % 1;
    ctx.lineWidth = 1.9;

    let prevRingPts: (ProjectedPoint | null)[] | null = null;
    for (let r = 0; r < rings; r++) {
      const depthNorm = (r - flow) / rings;
      const z = -150 + depthNorm * 390;
      const radius =
        78 +
        beatFlux * 12 +
        Math.sin(r * 0.8 + t * 4) * 22 * activeEnergy;
      const twist = r * 0.12 + t * 0.5 + stereoBalance * 0.35;
      const currRingPts: (ProjectedPoint | null)[] = [];

      ctx.beginPath();
      let started = false;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2 + twist;
        const p = this.project3D(
          Math.cos(a) * radius,
          Math.sin(a) * radius,
          z,
          cw,
          fy,
          isLandscape,
          camera,
          stereoBalance * 0.5
        );
        currRingPts.push(p);
        if (p) {
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        }
      }
      ctx.strokeStyle = r % 2 === 0 ? dynPrimary : dynSecondary;
      ctx.stroke();

      if (prevRingPts) {
        ctx.strokeStyle = dynPrimary + '35';
        ctx.lineWidth = 1;
        for (let k = 0; k < sides; k += 2) {
          const p1 = prevRingPts[k];
          const p2 = currRingPts[k];
          if (p1 && p2) {
            ctx.beginPath();
            ctx.moveTo(p1.sx, p1.sy);
            ctx.lineTo(p2.sx, p2.sy);
            ctx.stroke();
          }
        }
        ctx.lineWidth = 1.9;
      }
      prevRingPts = currRingPts;
    }
  }
}
